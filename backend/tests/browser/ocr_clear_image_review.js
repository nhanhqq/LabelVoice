async page => {
 await page.goto('http://127.0.0.1:8080/');
 const base64=await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=600;
  const c=canvas.getContext('2d');c.fillStyle='white';c.fillRect(0,0,1600,600);c.fillStyle='black';c.font='44px Arial';
  ['THÀNH PHẦN','Sữa bò tươi, vitamin A và vitamin D3.','Bảo quản nơi khô ráo, thoáng mát.','Tránh ánh nắng trực tiếp.'].forEach((line,i)=>c.fillText(line,80,100+i*100));
  return canvas.toDataURL('image/png').split(',')[1];
 });
 await page.locator('#photo-reading-mode').selectOption('text',{force:true});
 await page.locator('#label-image').setInputFiles({name:'clear-vietnamese-label.png',mimeType:'image/png',buffer:Buffer.from(base64,'base64')});
 await page.waitForFunction(()=>!document.querySelector('#ocr-workspace').hasAttribute('aria-busy'),{},{timeout:90000});
 const text=await page.locator('#ocr-text').inputValue();
 if(!text.includes('Sữa bò tươi'))throw new Error('Clear Vietnamese label rejected or misread: '+text+' / '+await page.locator('#ocr-status').textContent());
 if(await page.locator('#listen-label-text').isDisabled())throw new Error('Clear text cannot be read');
 return {text,confidence:await page.locator('#ocr-workspace').getAttribute('data-ocr-confidence')};
}
