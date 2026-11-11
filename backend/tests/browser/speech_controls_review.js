async page => {
  const check = (value, message) => { if (!value) throw new Error(message); };
  await page.addInitScript(() => {
    window.speechReview = { spoken:0, plays:0, pauses:0, voices:[] };
    window.SpeechSynthesisUtterance = function(text) { this.text=text; };
    Object.defineProperty(window, 'speechSynthesis', {configurable:true,value:{
      getVoices:()=>window.speechReview.voices,
      addEventListener:()=>{}, cancel:()=>{}, pause:()=>{}, resume:()=>{},
      speak:()=>window.speechReview.spoken++,
    }});
    Object.defineProperty(HTMLMediaElement.prototype,'src',{configurable:true,get(){return this.reviewSrc;},set(value){this.reviewSrc=value;}});
    HTMLMediaElement.prototype.load=function(){};
    HTMLMediaElement.prototype.play=function(){window.speechReview.plays++;this.onplaying?.();return Promise.resolve();};
    HTMLMediaElement.prototype.pause=function(){window.speechReview.pauses++;};
  });
  await page.route('**/v1/speech', route=>route.fulfill({status:503,contentType:'application/json',body:'{}'}));
  await page.goto('http://127.0.0.1:8080/');
  await page.evaluate(()=>{ window.pendingSpeech=window.LabelVoiceSpeech.speak('Do not speak after stop'); });
  await page.waitForTimeout(100);
  await page.locator('#stop-speech').click();
  await page.evaluate(()=>{window.speechReview.voices=[{lang:'vi-VN',name:'Vietnamese'}];});
  await page.evaluate(()=>window.pendingSpeech);
  check(await page.evaluate(()=>window.speechReview.spoken===0),'Voice started after stop');
  await page.unroute('**/v1/speech');
  await page.route('**/v1/speech', route=>route.fulfill({status:200,contentType:'audio/mpeg',body:'simulated audio'}));
  await page.locator('#speech-speed').selectOption('0.8');
  await page.evaluate(()=>window.LabelVoiceSpeech.speak('Cloud controls review'));
  check(await page.locator('#speech-audio').evaluate(el=>el.playbackRate===0.8),'Cloud speed missing');
  await page.locator('#speech-audio').evaluate(el=>el.dispatchEvent(new Event('pause')));
  check(await page.locator('#pause-speech').textContent()==='Đọc tiếp','Native pause did not sync main control');
  await page.locator('#speech-audio').evaluate(el=>el.dispatchEvent(new Event('playing')));
  await page.locator('#pause-speech').click();
  check(await page.locator('#pause-speech').textContent()==='Đọc tiếp','Cloud pause missing');
  await page.locator('#pause-speech').click();
  check(await page.evaluate(()=>window.speechReview.plays===2),'Cloud resume missing');
  await page.locator('#speech-speed').selectOption('1.15');
  check(await page.locator('#speech-audio').evaluate(el=>el.playbackRate===1.15),'Cloud live speed update missing');
  await page.locator('#repeat-speech').click();
  await page.waitForFunction(()=>window.speechReview.plays===3);
  await page.locator('#stop-speech').click();
  check(!await page.locator('#speech-audio').isVisible(),'Cloud audio remained visible after stop');
  const context = await page.context().browser().newContext();
  await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage blocked');}}));
  const privatePage = await context.newPage();
  const storageErrors=[];
  privatePage.on('pageerror',error=>storageErrors.push(error.message));
  await privatePage.goto('http://127.0.0.1:8080/');
  check(await privatePage.locator('body').evaluate(el=>el.classList.contains('reading-mode')), 'Default large text fails without storage');
  await privatePage.locator('#reading-toggle').click();
  await privatePage.locator('#reading-toggle').click();
  check(await privatePage.locator('body').evaluate(el=>el.classList.contains('reading-mode')),'Large text fails when storage blocked');
  await privatePage.locator('#speech-speed').selectOption('0.8');
  await privatePage.route('**/v1/products/*',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
  await privatePage.locator('.additional-tools > summary').click();
  await privatePage.locator('#history-opt-in').check();
  await privatePage.locator('#gtin-input').fill('8934673576390');await privatePage.locator('#lookup-form').evaluate(el=>el.requestSubmit());
  await privatePage.waitForFunction(()=>!document.querySelector('#lookup-form button[type=submit]').disabled);
  await privatePage.locator('#clear-history').click();
  await privatePage.locator('#watch-input').fill('sữa');await privatePage.locator('#watch-form').evaluate(el=>el.requestSubmit());
  await privatePage.locator('#watch-save-opt-in').click();
  check(!await privatePage.locator('#watch-save-opt-in').isChecked(),'Blocked storage left watch save enabled');
  check(await privatePage.locator('#watch-list li').count()===1,'Storage failure lost session watch terms');
  await privatePage.locator('#clear-watch-list').click();
  check(await privatePage.locator('#watch-list li').count()===0,'Cannot clear session list without storage');
  check(storageErrors.length===0,'Blocked storage broke page: '+storageErrors.join('; '));
  await context.close();
  return {passed:['stop while device voice initializes','Cloud pause/resume','Cloud replay','Cloud speed change','Cloud stop'], provider:'simulated; no paid synthesis'};
}
