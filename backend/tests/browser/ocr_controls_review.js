async page => {
 const check=(value,message)=>{if(!value)throw new Error(message);};
 await page.goto('http://127.0.0.1:8080/');
 await page.evaluate(()=>{
  window.ocrReview={confidence:60,sizes:[],pending:false};
  Tesseract.createWorker=async()=>({setParameters:async()=>{},terminate:async()=>{},recognize:async canvas=>{
   ocrReview.sizes.push([canvas.width,canvas.height]);
   if(ocrReview.pending)await new Promise(resolve=>ocrReview.resolve=resolve);
   return {data:{confidence:ocrReview.confidence,text:'Sữa bò tươi, vitamin A và D3.'}};
  }});
 });
 const image=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=800;c.height=500;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,800,500);return c.toDataURL().split(',')[1];});
 await page.locator('#photo-reading-mode').selectOption('text',{force:true});
 const upload=()=>page.locator('#label-image').setInputFiles({name:'label.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
 const idle=()=>page.waitForFunction(()=>!document.querySelector('#ocr-workspace').hasAttribute('aria-busy'));
 await upload();await idle();
 check(await page.locator('#ocr-text').inputValue()==='','Uncertain text automatically accepted');
 check(await page.locator('#ocr-draft-region').isVisible(),'Uncertain draft unavailable');
 await page.locator('#ocr-draft-region summary').click();await page.locator('#use-ocr-draft').click();
 check((await page.locator('#ocr-text').inputValue()).includes('Sữa bò'),'Draft cannot be edited');
 check(await page.locator('#listen-label-text').isEnabled(),'Draft cannot be listened to intentionally');
 check(await page.locator('#apply-ocr').isDisabled(),'Draft bypasses review confirmation');
 await page.locator('.photo-options > summary').click();
 await page.locator('#select-photo-region').click();await page.locator('#label-preview').scrollIntoViewIfNeeded();const box=await page.locator('#label-preview').boundingBox();
 await page.mouse.move(box.x+box.width*.2,box.y+box.height*.2);await page.mouse.down();await page.mouse.move(box.x+box.width*.7,box.y+box.height*.7,{steps:4});await page.mouse.up();
 await idle();
 check(await page.locator('#reset-photo-region').isVisible(),'Crop not selected');
 await page.evaluate(()=>ocrReview.confidence=90);await page.locator('#reread-label-photo').click();await idle();
 check(await page.evaluate(()=>ocrReview.sizes.at(-1)[0]<ocrReview.sizes[0][0]),'OCR ignored selected region');
 await page.locator('#reset-photo-region').click();check(!await page.locator('#photo-crop-box').isVisible(),'Reset crop failed');
 await page.locator('#reread-label-photo').click();await idle();
 check(await page.evaluate(()=>ocrReview.sizes.at(-1)[0]===ocrReview.sizes[0][0]),'Whole image not restored');
 await page.evaluate(()=>ocrReview.pending=true);await page.locator('#reread-label-photo').click();await page.waitForFunction(()=>typeof ocrReview.resolve==='function');
 await page.locator('#clear-ocr').click();await page.evaluate(()=>ocrReview.resolve());
 check(!await page.locator('#ocr-workspace').isVisible(),'Cancel running OCR reopened view');
 check(await page.locator('#ocr-text').inputValue()==='','Cancelled recognition wrote text');
 await page.locator('#label-image').setInputFiles({name:'wrong.txt',mimeType:'text/plain',buffer:Buffer.from('text')});
 check((await page.locator('#ocr-status').textContent()).includes('không phải ảnh'),'Wrong file not explained');
 check(await page.locator('#reread-label-photo').isDisabled(),'Invalid file can be reread');
 await page.locator('#label-image').setInputFiles({name:'large.png',mimeType:'image/png',buffer:Buffer.alloc(12*1024*1024+1)});
 check((await page.locator('#ocr-status').textContent()).includes('12 MB'),'Oversized file not explained');
 await page.locator('#enter-manual-text').click();await page.locator('#ocr-text').fill('Nội dung nhãn được nhập tay.');await page.locator('#ocr-advanced').evaluate(el=>el.open=true);await page.locator('#ocr-confirm').check();
 await page.locator('#apply-ocr').click();check(await page.locator('#gtin-input').evaluate(el=>el===document.activeElement),'Missing barcode has no focus guidance');
 await page.locator('#gtin-input').fill('8934673576390');
 for(const key of ['ingredients_text','allergens','may_contain_allergens','nutrition','name']){
  await page.locator('#ocr-field').selectOption(key);await page.locator('#ocr-text').fill('Nội dung riêng '+key);await page.locator('#ocr-advanced').evaluate(el=>el.open=true);await page.locator('#ocr-confirm').check();await page.locator('#apply-ocr').click();
  check((await page.locator('#product-card').textContent()).includes('Nội dung riêng '+key),'Manual field not applied: '+key);
 }
 return {passed:['uncertain draft view/use','review gate','crop/reread/reset','cancel running recognition','invalid/oversize file','manual fallback without barcode','all manual field types']};
}
