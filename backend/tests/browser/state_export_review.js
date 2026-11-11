async page => {
 const check=(value,message)=>{if(!value)throw new Error(message);};
 const f=value=>({value,evidence_state:value===null?'UNKNOWN':'PRESENT',source_refs:['off:review'],alternatives:[],warnings:[]});
 const product={data_mode:'open_food_facts',fields:{name:f('Sữa kiểm tra'),ingredients_text:f('Sữa bò, vitamin A'),allergens:f(null),quantity:f('1 l'),nutrition:f({'energy-kcal_100g':60.3,'energy-kcal_unit':'kcal',calcium_100g:0.11,calcium_unit:'g'})}};
 let secondary=202;
 await page.addInitScript(()=>{const timer=setTimeout.bind(window);window.setTimeout=(cb,ms,...args)=>timer(cb,ms===6000?80:ms,...args);});
 await page.route('**/v1/products/*',async route=>{
   if(route.request().url().endsWith('8935005801135')){
     if(secondary==='slow')await new Promise(resolve=>setTimeout(resolve,250));
     return route.fulfill({status:secondary==='slow'?404:secondary,contentType:'application/json',body:'{}'});
   }
   return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(product)});
 });
 await page.goto('http://127.0.0.1:8080/');await page.evaluate(()=>localStorage.clear());await page.reload();
 await page.locator('.additional-tools > summary').click();
 const add=async text=>{await page.locator('#watch-input').fill(text);await page.locator('#watch-form').evaluate(el=>el.requestSubmit());};
 await add('x');check(await page.locator('#watch-error').isVisible(),'One character watch accepted');
 for(let i=0;i<20;i++)await add('term'+i);
 await add('term20');check(await page.locator('#watch-list li').count()===20,'Watch limit broken');
 check(await page.locator('#watch-error').isVisible(),'Watch limit has no explanation');
 await page.locator('#watch-save-opt-in').check();await page.reload();await page.locator('.additional-tools > summary').click();
 check(await page.locator('#watch-list li').count()===20,'Saved watch list not restored');
 await page.locator('#watch-save-opt-in').uncheck();await page.reload();await page.locator('.additional-tools > summary').click();
 check(await page.locator('#watch-list li').count()===0,'Turning off watch persistence did not clear storage');
 const submit=async code=>{await page.locator('#gtin-input').fill(code);await page.locator('#lookup-form').evaluate(el=>el.requestSubmit());await page.waitForFunction(()=>!document.querySelector('#lookup-form button[type=submit]').disabled);};
 await submit('8934673576390');check(await page.locator('.history-code').count()===0,'History stored without opt in');
 await add('không-có-trong-nhãn');
 check((await page.locator('#watch-results-status').textContent()).includes('Chưa tìm thấy'),'No-match guidance missing');
 await page.locator('#history-opt-in').check();await submit('8934673576390');await page.locator('#history-opt-in').uncheck();
 await submit('000000000000');await page.locator('#history-opt-in').check();check(await page.locator('.history-code').count()===1,'Disabled history kept recording');
 const downloadPromise=page.waitForEvent('download');await page.locator('#export-summary').click();const download=await downloadPromise;
 const stream=await download.createReadStream();const chunks=[];for await(const chunk of stream)chunks.push(chunk);const text=Buffer.concat(chunks).toString('utf8');
 check(text.includes('110 mg'),'Export lost readable calcium unit');
 check(!text.includes('calcium_100g'),'Export contains raw nutrition keys');
 check(!text.includes('Chất gây dị ứng được ghi nhận — Chưa có'),'Export resurrected unknown field');
 check(text.includes('Sữa kiểm tra')&&text.includes('Sữa bò, vitamin A'),'Export missed visible values');
 await page.locator('#open-compare').click();await page.locator('#compare-gtin-a').fill('8934673576390');await page.locator('#compare-gtin-b').fill('8934673576390');
 await page.locator('#compare-form').evaluate(el=>el.requestSubmit());check(await page.locator('#compare-error').isVisible(),'Duplicate comparison accepted');
 await page.locator('#compare-gtin-b').fill('8935005801135');await page.locator('#compare-form').evaluate(el=>el.requestSubmit());
 await page.waitForFunction(()=>!document.querySelector('#compare-submit').disabled);
 check((await page.locator('#compare-results').textContent()).includes('đang xử lý'),'202 comparison treated as product');
 secondary='slow';await page.locator('#compare-form').evaluate(el=>el.requestSubmit());await page.waitForFunction(()=>!document.querySelector('#compare-submit').disabled);
 check((await page.locator('#compare-results').textContent()).includes('Chưa kết nối'),'Slow comparison stuck or lost partial result');
 await page.locator('#close-compare').click();await submit('8935005801135');
 check(await page.locator('#retry-lookup').isVisible(),'Timeout lacks retry button');
 await page.evaluate(()=>{document.querySelector('#label-image').click=()=>window.reviewPhotoRequested=true;});
 await page.locator('#lookup-read-photo').click();check(await page.evaluate(()=>window.reviewPhotoRequested),'Photo fallback did not trigger file input');
 secondary=404;await page.locator('#retry-lookup').click();await page.waitForFunction(()=>!document.querySelector('#lookup-form button[type=submit]').disabled);
 check((await page.locator('#result-status').textContent()).includes('không có'),'Retry did not execute');
 await page.reload();await page.locator('.additional-tools > summary').click();await page.locator('#history-opt-in').check();
 check(await page.locator('.history-code').count()>=1,'Saved history unavailable after reload');
 return {passed:['watch bounds/persistence/disable','history opt in/off','export content/units/no unknown','duplicate comparison','202 comparison','comparison timeout with partial result','lookup timeout/retry/photo fallback']};
}
