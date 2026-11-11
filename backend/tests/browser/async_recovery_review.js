async page => {
 const check=(value,message)=>{if(!value)throw new Error(message);};
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 let mode='offline';let pending;
 await page.route('**/v1/products/*',async route=>{
  if(mode==='offline')return route.abort();
  if(mode==='pending')return new Promise(resolve=>{pending=()=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({fields:{name:{value:'OLD RESULT',evidence_state:'PRESENT'}},data_mode:'open_food_facts'})}).then(resolve);});
  return route.fulfill({status:404,contentType:'application/json',body:'{}'});
 });
 await page.goto('http://127.0.0.1:8080/');
 const submit=async code=>{await page.locator('#gtin-input').fill(code);await page.locator('#lookup-form').evaluate(el=>el.requestSubmit());};
 await submit('8934673576390');await page.waitForFunction(()=>!document.querySelector('#lookup-form button[type=submit]').disabled);
 check((await page.locator('#result-status').textContent()).includes('Không kết nối'),'Offline recovery guidance missing');
 mode='pending';await submit('8934673576390');await page.waitForTimeout(100);
 mode='missing';await submit('8935005801135');await page.waitForFunction(()=>!document.querySelector('#lookup-form button[type=submit]').disabled);
 await pending();await page.waitForTimeout(100);
 check(!await page.locator('#product-card').textContent(),'Old result overwrote newer lookup');
 await page.locator('#photo-reading-mode').selectOption('text',{force:true});
 await page.evaluate(()=>{Tesseract.createWorker=()=>new Promise(resolve=>window.resolveReviewWorker=resolve);});
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=400;c.height=100;c.getContext('2d').fillRect(0,0,400,100);return c.toDataURL().split(',')[1];});
 await page.locator('#label-image').setInputFiles({name:'pending.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
 await page.waitForFunction(()=>typeof resolveReviewWorker==='function');
 check(await page.locator('#clear-ocr').isEnabled(),'Cannot cancel OCR startup');
 await page.locator('#clear-ocr').click();
 await page.evaluate(()=>resolveReviewWorker({terminate:async()=>{window.reviewTerminated=true;},setParameters:async()=>{},recognize:async()=>({data:{text:'STALE OCR',confidence:99}})}));
 await page.waitForFunction(()=>window.reviewTerminated===true);
 check(!await page.locator('#ocr-workspace').isVisible(),'Cancelled OCR reopened workspace');
 check(await page.locator('#ocr-text').inputValue()==='','Cancelled OCR wrote stale text');
 check(await page.locator('#choose-label-image').isEnabled(),'Cannot select another image after cancel');
 await page.locator('#label-image').setInputFiles({name:'bad.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
 await page.waitForFunction(()=>!document.querySelector('#ocr-workspace').hasAttribute('aria-busy'));
 check(await page.locator('#enter-manual-text').isEnabled(),'Broken image blocked manual entry');
 await page.locator('#enter-manual-text').click();await page.locator('#ocr-text').fill('Đọc chữ nhập tay sau lỗi ảnh.');
 check(await page.locator('#listen-label-text').isEnabled(),'Manual fallback failed after corrupt image');
 check(errors.length===0,errors.join('; '));
 return {passed:['offline retry enabled','stale lookup ignored','cancel initializing OCR','release stale worker','corrupt image recovery','manual fallback'],errors};
}
