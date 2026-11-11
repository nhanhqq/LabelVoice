async page => {
  const check=(value,message)=>{if(!value)throw new Error(message);};
  await page.goto('http://127.0.0.1:8080/');
  const image=await page.evaluate(()=>{
    const code='8935005801135';
    const left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
    const alternate=['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
    const parity=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'][Number(code[0])];
    let bits='101';
    for(let i=1;i<=6;i++)bits+=(parity[i-1]==='L'?left:alternate)[Number(code[i])];
    bits+='01010';
    for(let i=7;i<13;i++)bits+=left[Number(code[i])].replace(/[01]/g,c=>c==='0'?'1':'0');
    bits+='101';
    const canvas=document.createElement('canvas');canvas.width=1100;canvas.height=600;
    const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,1100,600);ctx.fillStyle='black';
    for(let i=0;i<bits.length;i++)if(bits[i]==='1')ctx.fillRect(420+i*3,260,3,160);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('#label-image').setInputFiles({name:'barcode-photo.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await page.locator('#photo-barcode-result').waitFor({state:'visible'});
  check((await page.locator('#photo-barcode-message').textContent()).includes('8935005801135'),'Wrong EAN13');
  check(await page.locator('#ocr-text').inputValue()==='','Barcode produced text noise');
  await page.waitForFunction(()=>document.querySelector('#gtin-input').value==='8935005801135');
  check(await page.locator('#gtin-input').inputValue()==='8935005801135','Lookup did not use decoded code');
  await page.locator('.photo-options > summary').click();
  await page.locator('#photo-reading-mode').selectOption('text');
  await page.evaluate(()=>{window.Tesseract.createWorker=async()=>({setParameters:async()=>{},recognize:async()=>({data:{confidence:12,text:'fake unreadable noise'}}),terminate:async()=>{}});});
  await page.locator('#reread-label-photo').click();
  await page.waitForFunction(()=>!document.querySelector('#ocr-workspace').hasAttribute('aria-busy'));
  check(await page.locator('#ocr-text').inputValue()==='','Low confidence garbage exposed as readable text');
  check(await page.locator('#listen-label-text').isDisabled(),'Garbage can be read aloud');
  return {passed:['EAN13 image decode','lookup decoded code','separate barcode/text modes','reject low-confidence noise']};
}
