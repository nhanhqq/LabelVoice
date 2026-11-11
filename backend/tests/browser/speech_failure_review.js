async page => {
 const check=(value,message)=>{if(!value)throw new Error(message);};
 await page.addInitScript(()=>{
  window.audioReview={voices:false,spoken:0,blockPlay:true};
  window.SpeechSynthesisUtterance=function(text){this.text=text;};
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>audioReview.voices?[{lang:'vi-VN',name:'Vietnamese'}]:[],addEventListener:()=>{},cancel:()=>{},speak:u=>{audioReview.spoken++;u.onstart?.();}}});
  Object.defineProperty(HTMLMediaElement.prototype,'src',{configurable:true,get(){return this.testSrc;},set(value){this.testSrc=value;}});
  HTMLMediaElement.prototype.load=function(){};HTMLMediaElement.prototype.pause=function(){};
  HTMLMediaElement.prototype.play=function(){if(audioReview.blockPlay)return Promise.reject(new Error('Autoplay blocked'));this.onplaying?.();return Promise.resolve();};
  const timer=window.setTimeout.bind(window);window.setTimeout=(callback,delay,...args)=>timer(callback,delay===12000?50:delay,...args);
 });
 let response=503;
 await page.route('**/v1/speech',route=>route.fulfill({status:response,contentType:response===200?'audio/mpeg':'application/json',body:response===200?'mock mp3':JSON.stringify({code:response===413?'SPEECH_TEXT_TOO_LONG':'NOT_READY'})}));
 await page.goto('http://127.0.0.1:8080/');
 await page.evaluate(()=>LabelVoiceSpeech.speak('Không có voice'));
 check((await page.locator('#speech-status').textContent()).includes('chưa có giọng'),'Missing voice not explained');
 check(!await page.locator('#stop-speech').isVisible(),'Missing voice stuck loading');
 response=413;await page.evaluate(()=>LabelVoiceSpeech.speak('Long input'));
 check((await page.locator('#speech-status').textContent()).includes('quá dài'),'413 not explained');
 check(!await page.locator('#stop-speech').isVisible(),'413 stuck loading');
 response=200;await page.evaluate(()=>{audioReview.voices=true;return LabelVoiceSpeech.speak('Cloud audio blocked');});
 check((await page.locator('#speech-status').textContent()).includes('Phát'),'Blocked autoplay no recovery');
 check(await page.locator('#speech-audio').isVisible(),'Blocked autoplay has no manual player');
 await page.locator('#speech-audio').evaluate(el=>el.onerror());
 await page.waitForFunction(()=>audioReview.spoken===1);
 await page.locator('#stop-speech').click();
 await page.evaluate(()=>{
  window.fetch=(url,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError'))));
  return LabelVoiceSpeech.speak('Slow provider should fall back');
 });
 await page.waitForFunction(()=>audioReview.spoken===2);
 await page.locator('#stop-speech').click();
 return {passed:['no voice guidance','413 recovery','blocked autoplay manual player','broken Cloud audio device fallback','provider timeout device fallback','stop after fallback']};
}
