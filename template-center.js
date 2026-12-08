(function(){
'use strict';
const OWNER='Dora-lou',REPO='amazon-variation-merge-tool',BRANCH='main';
const BUNDLE_PATH='templates/amazon-template-library.zip',MANIFEST_PATH='templates/manifest.json';
const RAW_BUNDLE='https://raw.githubusercontent.com/Dora-lou/amazon-variation-merge-tool/main/templates/amazon-template-library.zip';
const TOKEN_KEY='amazonTemplateCenter.githubToken.v1';
const $=id=>document.getElementById(id);
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
let token=sessionStorage.getItem(TOKEN_KEY)||localStorage.getItem(TOKEN_KEY)||'',selectedFile=null,currentManifest=null;
function status(id,msg,kind){const el=$(id);if(el){el.textContent=msg;el.className='notice'+(kind?' '+kind:'')}}
async function github(path,method,body){
 const headers={'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Authorization':'Bearer '+token};
 const options={method:method||'GET',headers:headers};
 if(body!==undefined){headers['Content-Type']='application/json';options.body=JSON.stringify(body)}
 const response=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO+path,options),raw=await response.text();
 let data={};try{data=raw?JSON.parse(raw):{}}catch(_){data={message:raw}}
 if(!response.ok)throw new Error((data.message||'GitHub API 请求失败')+'（HTTP '+response.status+'）');
 return data;
}
async function fetchZip(){
 const response=await fetch(RAW_BUNDLE+'?v='+Date.now(),{cache:'no-store'});
 if(!response.ok)throw new Error('无法读取 GitHub 模板包（HTTP '+response.status+'）');
 const zip=await JSZip.loadAsync(await response.arrayBuffer()),file=zip.file('manifest.json');
 if(!file)throw new Error('模板包缺少 manifest.json');
 const manifest=JSON.parse(await file.async('string'));
 if(!Array.isArray(manifest.templates))throw new Error('模板索引格式不正确');
 return{zip:zip,manifest:manifest};
}
function sizeText(bytes){const n=Number(bytes)||0;return n>=1048576?(n/1048576).toFixed(2)+' MB':Math.max(1,Math.round(n/1024))+' KB'}
function dateText(value){if(!value)return'—';const d=new Date(value);return Number.isNaN(d.getTime())?String(value):d.toLocaleString('zh-CN')}
function renderList(manifest){
 currentManifest=manifest;
 const items=(manifest.templates||[]).slice().sort((a,b)=>String(a.category||a.productType||'').localeCompare(String(b.category||b.productType||''),'zh-CN'));
 $('libraryCount').textContent='共 '+items.length+' 个模板 · 最近更新 '+dateText(manifest.updatedAt||manifest.version);
 if(!items.length){$('templateList').innerHTML='<div class="empty">云端模板库目前为空。上传第一份类目模板即可开始使用。</div>';return}
 $('templateList').innerHTML=items.map(item=>{
  const title=esc(item.category||item.productType||item.filename||'未命名模板');
  const detail=[item.productType?'Product Type：'+item.productType:'',item.marketplace?'站点：'+item.marketplace:'',item.filename||'',sizeText(item.size),item.updatedAt?'更新：'+dateText(item.updatedAt):''].filter(Boolean).map(esc).join(' · ');
  return '<div class="template-item"><div><div class="template-title">'+title+'</div><div class="template-meta">'+detail+'</div>'+(item.notes?'<div class="template-meta">备注：'+esc(item.notes)+'</div>':'')+'</div><div class="template-actions"><button data-download="'+esc(item.id)+'">下载</button><button class="danger" data-delete="'+esc(item.id)+'">删除</button></div></div>';
 }).join('');
}
async function refreshLibrary(){
 status('libraryStatus','正在从 GitHub 读取模板库…','info');
 try{const loaded=await fetchZip();renderList(loaded.manifest);status('libraryStatus','已从 GitHub 读取云端模板。所有设备都会使用这份共享模板库。','')}
 catch(error){$('libraryCount').textContent='读取失败';$('templateList').innerHTML='<div class="empty">'+esc(error.message)+'</div>';status('libraryStatus',error.message,'error')}
}
async function verifyToken(candidate){
 const headers={'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28','Authorization':'Bearer '+candidate};
 const response=await fetch('https://api.github.com/user',{headers:headers}),user=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error((user.message||'Token 无效或已过期')+'（HTTP '+response.status+'）');
 const repoResponse=await fetch('https://api.github.com/repos/'+OWNER+'/'+REPO,{headers:headers}),repoData=await repoResponse.json().catch(()=>({}));
 if(!repoResponse.ok)throw new Error(repoData.message||'当前 Token 无法访问模板仓库');
 if(repoData.permissions&&repoData.permissions.push===false)throw new Error('当前 Token 没有此仓库的写入权限，请检查 Contents: Read and write');
 return user;
}
async function connect(){
 const candidate=$('githubToken').value.trim()||token;
 if(!candidate){status('authStatus','请先粘贴 Fine-grained Token。','warn');return}
 status('authStatus','正在验证 GitHub 授权…','info');
 try{
  const user=await verifyToken(candidate);token=candidate;sessionStorage.setItem(TOKEN_KEY,token);
  if($('rememberToken').checked)localStorage.setItem(TOKEN_KEY,token);else localStorage.removeItem(TOKEN_KEY);
  $('githubToken').value='';
  status('authStatus','已连接 GitHub：'+(user.login||'GitHub 用户')+'。此授权仅用于维护云端模板库。','');
 }catch(error){status('authStatus',error.message,'error')}
}
function disconnect(){
 token='';sessionStorage.removeItem(TOKEN_KEY);localStorage.removeItem(TOKEN_KEY);$('githubToken').value='';
 status('authStatus','已断开 GitHub。仍可查看和使用云端模板。','info');
}
function slug(value){return String(value||'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')}
function safeFilename(value){return String(value||'template.xlsx').replace(/[\/\\]/g,'_').replace(/[<>:"|?*\x00-\x1f]/g,'_')}
async function hash(buffer){const digest=await crypto.subtle.digest('SHA-256',buffer);return Array.from(new Uint8Array(digest)).map(v=>v.toString(16).padStart(2,'0')).join('')}
function toBase64(buffer){
 const bytes=buffer instanceof Uint8Array?buffer:new Uint8Array(buffer);let binary='';
 for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode.apply(null,bytes.subarray(i,Math.min(i+0x8000,bytes.length)));
 return btoa(binary);
}
async function inspectFile(file){
 selectedFile=file;$('fileInfo').textContent=file.name+' · '+sizeText(file.size)+' · 正在检查工作簿…';
 try{
  const buffer=await file.arrayBuffer(),workbookZip=await JSZip.loadAsync(buffer),workbookFile=workbookZip.file('xl/workbook.xml');
  if(!workbookFile)throw new Error('文件不是有效的 Excel 工作簿');
  const xml=await workbookFile.async('string'),sheets=(xml.match(/<sheet\b/g)||[]).length;
  let productType='';
  if(window.VariationEngine&&typeof VariationEngine.inspect==='function'){try{const result=await VariationEngine.inspect(buffer,file.name);productType=String(result.meta&&result.meta.product_type||'').trim()}catch(_){}}
  if(!productType)productType=file.name.replace(/\.(xlsx|xlsm)$/i,'').replace(/[()\s-]+/g,'_').toUpperCase();
  $('productType').value=productType;if(!$('category').value.trim())$('category').value=productType;
  $('fileInfo').textContent=file.name+' · '+sizeText(file.size)+' · '+sheets+' 个工作表 · 文件结构正常';
 }catch(error){selectedFile=null;$('fileInfo').textContent=error.message;status('uploadStatus','无法识别该文件：'+error.message,'error')}
}
async function commitBundle(zipBytes,manifest,message){
 if(!token)throw new Error('请先连接 GitHub');
 status('uploadStatus','正在把模板写入 GitHub，请不要关闭页面…','info');
 const ref=await github('/git/ref/heads/'+BRANCH,'GET'),parentSha=ref.object.sha,parent=await github('/git/commits/'+parentSha,'GET');
 const zipBlob=await github('/git/blobs','POST',{content:toBase64(zipBytes),encoding:'base64'});
 const manifestBlob=await github('/git/blobs','POST',{content:JSON.stringify(manifest,null,2)+'\n',encoding:'utf-8'});
 const tree=await github('/git/trees','POST',{base_tree:parent.tree.sha,tree:[
  {path:BUNDLE_PATH,mode:'100644',type:'blob',sha:zipBlob.sha},
  {path:MANIFEST_PATH,mode:'100644',type:'blob',sha:manifestBlob.sha}
 ]});
 const commit=await github('/git/commits','POST',{message:message,tree:tree.sha,parents:[parentSha]});
 await github('/git/refs/heads/'+BRANCH,'PATCH',{sha:commit.sha,force:false});
 return commit.sha;
}
async function upload(){
 if(!selectedFile){status('uploadStatus','请先选择一份 .xlsx 或 .xlsm 模板。','warn');return}
 if(!token){status('uploadStatus','上传到云端需要先连接 GitHub。已保存的模板仍可在所有设备使用。','warn');return}
 const productType=$('productType').value.trim().toUpperCase(),category=$('category').value.trim();
 if(!productType||!category){status('uploadStatus','请填写 Product Type 和工作台显示名称。','warn');return}
 if(!/\.(xlsx|xlsm)$/i.test(selectedFile.name)){status('uploadStatus','仅支持 .xlsx 和 .xlsm 文件。','error');return}
 if(selectedFile.size>15*1024*1024){status('uploadStatus','单个模板请控制在 15 MB 以内。','error');return}
 const marketplace=$('marketplace').value||'US';
 const id=slug((marketplace==='US'?'':marketplace+'-')+productType);if(!id){status('uploadStatus','Product Type 无法生成有效模板编号。','error');return}
 try{
  const loaded=await fetchZip(),zip=loaded.zip,manifest=loaded.manifest;
  const existingIndex=manifest.templates.findIndex(item=>(String(item.productType||'').toUpperCase()===productType&&String(item.marketplace||manifest.marketplace||'US').toUpperCase()===marketplace)||String(item.id)===id);
  const existing=existingIndex>=0?manifest.templates[existingIndex]:null;
  if(existing&&!window.confirm('云端已经存在「'+(existing.category||existing.productType)+'」模板。确定要用新文件替换吗？GitHub 会保留旧版本记录。'))return;
  const buffer=await selectedFile.arrayBuffer(),archive=await JSZip.loadAsync(buffer);
  if(!archive.file('xl/workbook.xml'))throw new Error('文件缺少 xl/workbook.xml，不是有效的 Excel 模板');
  const workbookXml=await archive.file('xl/workbook.xml').async('string'),sheetCount=(workbookXml.match(/<sheet\b/g)||[]).length;
  const filename=safeFilename(selectedFile.name),path='files/'+id+'/'+filename;
  if(existing&&existing.path)zip.remove(String(existing.path));
  zip.file(path,buffer,{date:new Date()});
  const now=new Date().toISOString();
  const entry={id:id,category:category,productType:productType,marketplace:marketplace,filename:selectedFile.name,path:path,sourceFilename:selectedFile.name,sha256:await hash(buffer),size:selectedFile.size,sheets:sheetCount,notes:$('notes').value.trim(),createdAt:existing&&existing.createdAt?existing.createdAt:now,updatedAt:now,version:existing&&Number(existing.version)?Number(existing.version)+1:1};
  if(existingIndex>=0)manifest.templates.splice(existingIndex,1,entry);else manifest.templates.push(entry);
  manifest.version=now;manifest.updatedAt=now;manifest.schemaVersion=1;manifest.marketplace=manifest.marketplace||'US';
  zip.file('manifest.json',JSON.stringify(manifest,null,2)+'\n');
  const bytes=await zip.generateAsync({type:'uint8array',compression:'DEFLATE',compressionOptions:{level:6}});
  const commitSha=await commitBundle(bytes,manifest,(existing?'Replace':'Add')+' Amazon category template: '+productType);
  await refreshLibrary();
  status('uploadStatus','已保存到 GitHub 云端模板库。提交：'+commitSha.slice(0,7)+'。合并变体和 Listing 修改刷新后即可使用。','');
  $('templateFile').value='';$('fileInfo').textContent='模板已上传。你可以继续添加下一份。';selectedFile=null;$('notes').value='';
 }catch(error){status('uploadStatus',error.message,'error')}
}
async function removeTemplate(id){
 if(!token){status('libraryStatus','删除模板需要先连接 GitHub。','warn');return}
 const item=(currentManifest&&currentManifest.templates||[]).find(t=>String(t.id)===String(id));if(!item)return;
 if(!window.confirm('确定从云端模板库移除「'+(item.category||item.productType)+'」吗？GitHub 提交历史仍会保留旧版本。'))return;
 try{
  const loaded=await fetchZip(),zip=loaded.zip,manifest=loaded.manifest,target=manifest.templates.find(t=>String(t.id)===String(id));
  if(target&&target.path)zip.remove(String(target.path));
  manifest.templates=manifest.templates.filter(t=>String(t.id)!==String(id));
  const now=new Date().toISOString();manifest.version=now;manifest.updatedAt=now;
  zip.file('manifest.json',JSON.stringify(manifest,null,2)+'\n');
  const bytes=await zip.generateAsync({type:'uint8array',compression:'DEFLATE',compressionOptions:{level:6}});
  const commitSha=await commitBundle(bytes,manifest,'Remove Amazon category template: '+String(item.productType||item.id));
  await refreshLibrary();status('libraryStatus','模板已从当前云端目录移除。历史版本仍保留在 GitHub。提交：'+commitSha.slice(0,7),'');
 }catch(error){status('libraryStatus',error.message,'error')}
}
async function downloadTemplate(id){
 try{
  const loaded=await fetchZip(),item=loaded.manifest.templates.find(t=>String(t.id)===String(id));
  if(!item)throw new Error('模板记录不存在');
  const entry=loaded.zip.file(String(item.path||''));if(!entry)throw new Error('模板文件不存在');
  const blob=await entry.async('blob'),url=URL.createObjectURL(blob),anchor=document.createElement('a');
  anchor.href=url;anchor.download=item.filename||'amazon-template.xlsx';document.body.appendChild(anchor);anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
 }catch(error){status('libraryStatus',error.message,'error')}
}
function clearForm(){
 $('templateFile').value='';$('fileInfo').textContent='尚未选择文件。建议直接上传从亚马逊后台下载的原始类目模板。';
 $('productType').value='';$('category').value='';$('notes').value='';selectedFile=null;
}
function init(){
 $('connectGitHub').addEventListener('click',connect);$('disconnectGitHub').addEventListener('click',disconnect);
 $('templateFile').addEventListener('change',event=>{const file=event.target.files&&event.target.files[0];if(file)inspectFile(file)});
 $('uploadTemplate').addEventListener('click',upload);$('clearForm').addEventListener('click',clearForm);$('refreshLibrary').addEventListener('click',refreshLibrary);
 $('templateList').addEventListener('click',event=>{
  const d=event.target.closest('[data-download]'),r=event.target.closest('[data-delete]');
  if(d)downloadTemplate(d.dataset.download);if(r)removeTemplate(r.dataset.delete);
 });
 if(token){$('rememberToken').checked=!!localStorage.getItem(TOKEN_KEY);status('authStatus','检测到本机保存的 GitHub 授权。上传前会再次验证权限。','info')}
 else status('authStatus','未连接 GitHub。你仍然可以查看和使用已保存的云端模板。','info');
 refreshLibrary();
}
document.addEventListener('DOMContentLoaded',init);
})();