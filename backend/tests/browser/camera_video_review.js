async page => {
 const check=(value,message)=>{if(!value)throw new Error(message);};
 await page.goto('http://127.0.0.1:8080/');
 await page.route('**/v1/products/*',route=>route.fulfill({status:404,contentType:'application/json',body:'{}'}));
 await page.evaluate(()=>{
  delete window.BarcodeDetector;
  const code='8935005801135';
  const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
  const G=['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
  const parity='LGLGGL';let bits='101';for(let i=1;i<=6;i++)bits+=(parity[i-1]==='L'?L:G)[Number(code[i])];bits+='01010';for(let i=7;i<13;i++)bits+=L[Number(code[i])].replace(/[01]/g,c=>c==='0'?'1':'0');bits+='101';
  const c=document.createElement('canvas');c.width=960;c.height=540;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.fillStyle='black';for(let i=0;i<bits.length;i++)if(bits[i]==='1')ctx.fillRect(300+i*3,160,3,200);
  window.reviewCanvas=c;window.reviewStream=c.captureStream(10);
  navigator.mediaDevices.getUserMedia=async()=>window.reviewStream;
 });
 await page.locator('#start-camera').click();
 await page.waitForFunction(()=>document.querySelector('#gtin-input').value==='8935005801135');
 check(await page.evaluate(()=>reviewStream.getTracks().every(t=>t.readyState==='ended')),'Real video tracks not released');
 await page.evaluate(()=>{
  const c=reviewCanvas,x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,c.width,c.height);
  window.reviewStream=c.captureStream(10);
  window.BarcodeDetector=class {static async getSupportedFormats(){throw new Error('Native failure');}};
 });
 await page.locator('#start-camera').click();await page.waitForFunction(()=>document.querySelector('#camera-preview').readyState>=2);
 check(await page.locator('#stop-camera').isVisible(),'Native failure did not use fallback');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));});
 check(await page.evaluate(()=>reviewStream.getTracks().every(t=>t.readyState==='ended')),'Camera kept recording after leaving tab');
 return {passed:['actual canvas video decoded by real ZXing','real MediaStream tracks released','native detector failure fallback','visibility stop'],hardware:'synthetic MediaStream, not physical phone camera'};
}
