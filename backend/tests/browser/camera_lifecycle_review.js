async page => {
 const check=(value,message)=>{if(!value)throw new Error(message);};
 await page.addInitScript(()=>{
  window.cameraReview={stopped:0,deny:false,pending:false,detected:false};
  Object.defineProperty(HTMLMediaElement.prototype,'srcObject',{configurable:true,set(value){this.reviewStream=value;},get(){return this.reviewStream;}});
  Object.defineProperty(HTMLMediaElement.prototype,'readyState',{configurable:true,get(){return 4;}});
  Object.defineProperty(HTMLVideoElement.prototype,'videoWidth',{configurable:true,get(){return 1280;}});
  Object.defineProperty(HTMLVideoElement.prototype,'videoHeight',{configurable:true,get(){return 720;}});
  HTMLMediaElement.prototype.play=async()=>{};
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:async()=>{
    if(window.cameraReview.deny)throw new Error('Permission denied');
    if(window.cameraReview.pending)await new Promise(resolve=>window.cameraReview.resolve=resolve);
    return {getTracks:()=>[{stop:()=>window.cameraReview.stopped++}]};
  }});
  window.BarcodeDetector=class {static async getSupportedFormats(){return ['ean_13'];} async detect(){return window.cameraReview.detected?[{rawValue:'8935005801135'}]:[];}};
 });
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.route('**/v1/products/*',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
 await page.goto('http://127.0.0.1:8080/');
 await page.locator('#start-camera').click();await page.locator('#stop-camera').waitFor({state:'visible'});
 await page.locator('#stop-camera').click();check(await page.evaluate(()=>cameraReview.stopped===1),'Camera tracks not stopped');
 await page.evaluate(()=>cameraReview.deny=true);await page.locator('#start-camera').click();
 await page.waitForFunction(()=>document.querySelector('#camera-status').textContent.includes('Không mở'));
 check(await page.locator('#start-camera').isVisible(),'Cannot retry permission failure');
 await page.evaluate(()=>{cameraReview.deny=false;cameraReview.pending=true;});
 await page.locator('#start-camera').click();await page.waitForFunction(()=>typeof cameraReview.resolve==='function');
 await page.locator('#stop-camera').click();await page.evaluate(()=>cameraReview.resolve());
 await page.waitForFunction(()=>cameraReview.stopped===2);
 check(!await page.locator('#camera-region').isVisible(),'Cancelled permission reopened camera');
 await page.evaluate(()=>{cameraReview.pending=false;cameraReview.detected=true;});
 await page.locator('#start-camera').click();await page.waitForFunction(()=>document.querySelector('#gtin-input').value==='8935005801135');
 check(await page.evaluate(()=>cameraReview.stopped===3),'Camera did not stop after successful detection');
 await page.evaluate(()=>{
   delete window.BarcodeDetector;
   const original=CanvasRenderingContext2D.prototype.drawImage;
   CanvasRenderingContext2D.prototype.drawImage=function(...args){if(args[0] instanceof HTMLVideoElement)return;return original.apply(this,args);};
   ZXing.MultiFormatReader=class {decode(){return {getText:()=> '8934673576390'};}};
 });
 await page.locator('#start-camera').click();await page.waitForFunction(()=>document.querySelector('#gtin-input').value==='8934673576390');
 check(await page.evaluate(()=>cameraReview.stopped===4),'Fallback detection did not release camera');
 check(errors.length===0,errors.join('; '));
 return {passed:['open/stop','permission denied/retry','cancel pending permission','detect/release tracks','ZXing fallback without native detector'],errors};
}
