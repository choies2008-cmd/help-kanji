/* ?볝겏?겼립 - local-first Japanese vocabulary app */
const STORAGE_KEY = "kotobacho_data_v1";

let appData = loadData();
let session = { queue: [], index: 0, direction: "kanji-hira", answerType: "choice", current: null, answered: false, question: null };
let toastTimer;
let answerTransitionTimer;
let selectedWordIds=new Set();

function nowISO(){ return new Date().toISOString(); }
function loadData(){
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if(saved && Array.isArray(saved.words)) return {...saved, words:saved.words};
  } catch(e){ console.warn("????곗씠???쎄린 ?ㅽ뙣", e); }
  const createdAt = nowISO();
  const initial = {version:1, createdAt, lastBackupAt:null, restoredFrom:null, words:[]};
  localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  return initial;
}
function persist(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); renderWords(); renderBackupMeta(); }
function escapeHTML(value){ return String(value ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function formatDate(value){ if(!value) return "-"; return new Intl.DateTimeFormat("ko-KR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value)); }
function showToast(message){ const el=document.getElementById("toast"); el.textContent=message; el.classList.add("show"); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),2800); }

function goPage(name){
  document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));
  const page=document.getElementById(`page-${name}`); if(page) page.classList.add("active");
  document.querySelectorAll(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
  document.getElementById("mainNav").classList.remove("open");
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll("[data-page]").forEach(el=>el.addEventListener("click",e=>{e.preventDefault();goPage(el.dataset.page);}));
document.getElementById("menuToggle").addEventListener("click",()=>document.getElementById("mainNav").classList.toggle("open"));

document.addEventListener("keydown",e=>{
  if(e.key!=="Tab")return;
  const target=e.target;
  if(target instanceof HTMLTextAreaElement){
    e.preventDefault();
    const start=target.selectionStart,end=target.selectionEnd;
    target.setRangeText("\t",start,end,"end");
    return;
  }
  if(!(target instanceof HTMLElement)||!target.isContentEditable)return;
  e.preventDefault();
  const selection=window.getSelection();
  let range;
  if(selection?.rangeCount&&target.contains(selection.getRangeAt(0).commonAncestorContainer)){
    range=selection.getRangeAt(0);
    range.deleteContents();
  }else{
    range=document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
  }
  const tab=document.createTextNode("\t");
  range.insertNode(tab);
  range.setStartAfter(tab);
  range.collapse(true);
  selection?.removeAllRanges();
  selection?.addRange(range);
});

function renderWords(){
  const q=document.getElementById("searchInput").value.trim().toLowerCase();
  const status=document.getElementById("statusFilter").value;
  const words=appData.words.filter(w=>(status==="all"||w.status===status)&&[w.kanji,w.hiragana,w.meaning].some(v=>String(v).toLowerCase().includes(q)));
  for(const id of selectedWordIds)if(!appData.words.some(w=>w.id===id))selectedWordIds.delete(id);
  document.getElementById("wordCount").textContent=appData.words.length;
  document.getElementById("emptyState").style.display=words.length?"none":"block";
  const tbody=document.getElementById("wordTableBody");
  tbody.innerHTML=words.map(w=>`<tr>
    <td class="select-cell"><input type="checkbox" data-select-word="${escapeHTML(w.id)}" aria-label="${escapeHTML(w.kanji)} 선택" ${selectedWordIds.has(w.id)?"checked":""}></td>
    <td>${escapeHTML(w.kanji)}</td><td>${escapeHTML(w.hiragana)}</td><td>${escapeHTML(w.meaning)}</td>
    <td><span class="status-pill ${w.status==="memorized"?"memorized":""}">${w.status==="memorized"?"암기":"미암기"}</span></td>
    <td><div class="row-actions">
      <button class="menu-trigger" type="button" data-menu-toggle="${escapeHTML(w.id)}" aria-label="${escapeHTML(w.kanji)} 메뉴" aria-expanded="false">⋯</button>
      <div class="word-menu" data-word-menu="${escapeHTML(w.id)}">
        <button class="small-action" type="button" data-edit="${escapeHTML(w.id)}" aria-label="수정" title="수정">✎</button>
        <button class="small-action delete-action" type="button" data-delete="${escapeHTML(w.id)}" aria-label="삭제" title="삭제">🗑</button>
      </div>
    </div></td>
  </tr>`).join("");
  tbody.querySelectorAll("[data-select-word]").forEach(box=>box.addEventListener("change",()=>{
    if(box.checked)selectedWordIds.add(box.dataset.selectWord);else selectedWordIds.delete(box.dataset.selectWord);
    updateBulkSelectionUI();
  }));
  tbody.querySelectorAll("[data-menu-toggle]").forEach(button=>button.addEventListener("click",()=>{
    const menu=button.parentElement.querySelector(".word-menu");
    const open=!menu.classList.contains("open");
    tbody.querySelectorAll(".word-menu.open").forEach(item=>item.classList.remove("open"));
    tbody.querySelectorAll("[data-menu-toggle]").forEach(item=>item.setAttribute("aria-expanded","false"));
    if(open){menu.classList.add("open");button.setAttribute("aria-expanded","true");}
  }));
  tbody.querySelectorAll("[data-delete]").forEach(button=>button.addEventListener("click",()=>deleteWord(button.dataset.delete)));
  tbody.querySelectorAll("[data-edit]").forEach(button=>button.addEventListener("click",()=>editWord(button.dataset.edit)));
  updateBulkSelectionUI();
}
function updateBulkSelectionUI(){
  const visible=[...document.querySelectorAll("#wordTableBody [data-select-word]")];
  const selectAll=document.getElementById("selectAllWords");
  selectAll.checked=visible.length>0&&visible.every(box=>box.checked);
  selectAll.indeterminate=visible.some(box=>box.checked)&&!selectAll.checked;
  document.getElementById("selectedWordCount").textContent=`${selectedWordIds.size}개 선택`;
  const disabled=selectedWordIds.size===0;
  document.querySelectorAll(".bulk-actions button").forEach(button=>button.disabled=disabled);
}
document.getElementById("searchInput").addEventListener("input",renderWords);
document.getElementById("statusFilter").addEventListener("change",renderWords);
document.getElementById("selectAllWords").addEventListener("change",e=>{
  document.querySelectorAll("#wordTableBody [data-select-word]").forEach(box=>{
    box.checked=e.target.checked;
    if(box.checked)selectedWordIds.add(box.dataset.selectWord);else selectedWordIds.delete(box.dataset.selectWord);
  });
  updateBulkSelectionUI();
});
document.getElementById("markSelectedMemorized").addEventListener("click",()=>setSelectedStatus("memorized"));
document.getElementById("markSelectedUnmemorized").addEventListener("click",()=>setSelectedStatus("unmemorized"));
document.getElementById("deleteSelectedWords").addEventListener("click",()=>{
  if(!selectedWordIds.size||!confirm(`${selectedWordIds.size}개 단어를 삭제할까요?`))return;
  appData.words=appData.words.filter(word=>!selectedWordIds.has(word.id));
  selectedWordIds.clear();persist();
});
function setSelectedStatus(status){
  if(!selectedWordIds.size)return;
  appData.words.forEach(word=>{if(selectedWordIds.has(word.id))word.status=status;});
  persist();
}
function addWords(items){
  let added=0, skipped=0;
  for(const item of items){
    const kanji=String(item.kanji||"").trim(), hiragana=String(item.hiragana||"").trim(), meaning=String(item.meaning||"").trim();
    if(!kanji||!hiragana||!meaning){skipped++;continue;}
    if(appData.words.some(w=>w.kanji===kanji)){skipped++;continue;}
    appData.words.push({id:crypto.randomUUID?crypto.randomUUID():`${Date.now()}_${Math.random()}`,kanji,hiragana,meaning,status:"unmemorized",createdAt:nowISO()}); added++;
  }
  persist(); return {added,skipped};
}
function deleteWord(id){
  const word=appData.words.find(w=>w.id===id);if(!word)return;
  if(!confirm(`${word.kanji} 단어를 삭제할까요?`))return;
  appData.words=appData.words.filter(w=>w.id!==id);persist();showToast("단어를 삭제했어요.");
}
function editWord(id){
  const w=appData.words.find(x=>x.id===id);if(!w)return;
  const kanji=prompt("한자",w.kanji);if(kanji===null)return;
  const hiragana=prompt("히라가나 발음",w.hiragana);if(hiragana===null)return;
  const meaning=prompt("한국어 뜻",w.meaning);if(meaning===null)return;
  if(!kanji.trim()||!hiragana.trim()||!meaning.trim()){showToast("모든 항목을 입력해 주세요.");return;}
  w.kanji=kanji.trim();w.hiragana=hiragana.trim();w.meaning=meaning.trim();persist();showToast("단어를 수정했어요.");
}
const modal=document.getElementById("textModal");
function closeModal(){modal.hidden=true;}
document.getElementById("openTextModal").addEventListener("click",()=>{modal.hidden=false;document.getElementById("bulkText").focus();});
document.getElementById("closeTextModal").addEventListener("click",closeModal);
document.getElementById("cancelText").addEventListener("click",closeModal);
modal.addEventListener("click",e=>{if(e.target===modal)closeModal();});
document.getElementById("addTextWords").addEventListener("click",()=>{
  const raw=document.getElementById("bulkText").value.trim();if(!raw){showToast("단어를 입력해 주세요.");return;}
  const lines=raw.split(/\r?\n/).filter(x=>x.trim());
  const items=lines.map(line=>{const parts=line.split("\t");return {kanji:parts[0],hiragana:parts[1],meaning:parts.slice(2).join(" ").trim()};});
  const malformed=items.filter(x=>!x.kanji||!x.hiragana||!x.meaning).length;
  if(malformed){showToast(`${malformed}개 줄의 구분을 확인해 주세요.`);return;}
  const result=addWords(items);document.getElementById("bulkText").value="";closeModal();showToast(`${result.added}개 추가, ${result.skipped}개 건너뜀`);
});

function getDirection(){
  const directionsList=["kanji-hira","hira-kanji","korean-hira","hira-korean","korean-kanji","kanji-korean"];
  if(document.getElementById("randomDirection").checked)return directionsList[Math.floor(Math.random()*directionsList.length)];
  const field={kanji:"kanji",hiragana:"hira",meaning:"korean"};
  return `${field[document.getElementById("questionFrom").value]}-${field[document.getElementById("questionTo").value]}`;
}
const directions={
  "kanji-hira":{q:"kanji",a:"hiragana",label:"한자 → 발음"},
  "hira-kanji":{q:"hiragana",a:"kanji",label:"발음 → 한자"},
  "korean-hira":{q:"meaning",a:"hiragana",label:"한글 뜻 → 발음"},
  "hira-korean":{q:"hiragana",a:"meaning",label:"발음 → 한글 뜻"},
  "korean-kanji":{q:"meaning",a:"kanji",label:"한글 뜻 → 한자"},
  "kanji-korean":{q:"kanji",a:"meaning",label:"한자 → 한글 뜻"}
};
function syncDirectionPicker(changed){
  const from=document.getElementById("questionFrom"),to=document.getElementById("questionTo");
  if(from.value===to.value){
    const target=changed==="from"?to:from;
    target.value=[...target.options].find(option=>option.value!==(changed==="from"?from.value:to.value)).value;
  }
  const disabled=document.getElementById("randomDirection").checked;
  from.disabled=disabled;to.disabled=disabled;
  document.getElementById("directionPicker").classList.toggle("disabled",disabled);
}
document.getElementById("questionFrom").addEventListener("change",()=>syncDirectionPicker("from"));
document.getElementById("questionTo").addEventListener("change",()=>syncDirectionPicker("to"));
document.getElementById("randomDirection").addEventListener("change",()=>syncDirectionPicker());
syncDirectionPicker();
function shuffle(array){return [...array].sort(()=>Math.random()-.5);}
function startStudy(){
  clearTimeout(answerTransitionTimer);
  if(!appData.words.length){showToast("먼저 단어를 추가해 주세요.");goPage("words");return;}
  const only=document.getElementById("onlyUnmemorized").checked;
  const pool=appData.words.filter(w=>!only||w.status==="unmemorized");
  if(!pool.length){showToast("학습할 미암기 단어가 없습니다.");return;}
  const answerType=document.querySelector('input[name="answerType"]:checked').value;
  if(answerType==="choice" && pool.length<4){showToast("4지선다 학습에는 단어가 4개 이상 필요합니다.");return;}
  session={queue:shuffle(pool),index:0,direction:getDirection(),answerType,current:null,answered:false,question:null};
  goPage("session");renderQuestion();
}
document.getElementById("startStudy").addEventListener("click",startStudy);
document.getElementById("endStudy").addEventListener("click",()=>{clearTimeout(answerTransitionTimer);goPage("study");});
function renderQuestion(){
  clearTimeout(answerTransitionTimer);
  session.completed=false;
  const confirmButton=document.getElementById("confirmAnswer");
  const skipButton=document.getElementById("skipWord");
  confirmButton.hidden=session.answerType!=="written";
  confirmButton.disabled=false;
  skipButton.disabled=false;
  const mark=document.getElementById("answerMark");mark.className="answer-mark";mark.innerHTML="";
  const word=session.queue[session.index];if(!word){finishStudy();return;}
  session.current=word;session.answered=false;
  const direction=getDirection(),config=directions[direction];session.question={direction,config};
  document.getElementById("progressLabel").textContent=`${session.index+1} / ${session.queue.length}`;
  document.getElementById("progressBar").style.width=`${(session.index/session.queue.length)*100}%`;
  document.getElementById("questionTypeLabel").textContent=config.label;
  document.getElementById("questionPrompt").textContent=word[config.q];
  document.getElementById("feedback").textContent="";
  
  const area=document.getElementById("answerArea");area.innerHTML="";
  if(session.answerType==="choice"){
    const distractors=shuffle(appData.words.filter(w=>w.id!==word.id)).slice(0,3);
    const options=shuffle([word,...distractors]).map(w=>w[config.a]);
    area.innerHTML=`<div class="answer-options">${options.map((v,i)=>`<button class="answer-option" data-answer="${i}">${escapeHTML(v)}</button>`).join("")}</div>`;
    area.querySelectorAll("button").forEach((b,i)=>b.addEventListener("click",()=>checkAnswer(options[i],b)));
  }else{
    area.innerHTML=`<div class="written-row"><input id="writtenAnswer" type="text" autocomplete="off" placeholder="정답 입력"></div>`;
    const input=document.getElementById("writtenAnswer");
    input.addEventListener("keydown",e=>{if(e.key==="Enter")checkAnswer(input.value.trim());});input.focus();
  }

}
function normalizeAnswer(v){return String(v||"").trim().replace(/\s+/g,"").toLowerCase();}
function checkAnswer(value,button){
  if(session.answered)return;
  const correct=session.current[session.question.config.a];
  const ok=normalizeAnswer(value)===normalizeAnswer(correct);
  session.answered=true;
  session.current.status=ok?"memorized":"unmemorized";
  const mark=document.getElementById("answerMark");
  if(ok){
    mark.innerHTML='<svg class="answer-mark-shape" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="34" fill="none" stroke="currentColor" stroke-width="9"/></svg>';
  }else{
    const correctAnswer=document.createElement("span");
    correctAnswer.className="answer-mark-text";
    correctAnswer.textContent=correct;
    mark.replaceChildren(correctAnswer);
  }
  mark.className=`answer-mark show ${ok?"correct":"incorrect"}`;
  document.querySelectorAll(".answer-option").forEach(option=>{
    option.disabled=true;
    if(normalizeAnswer(option.textContent)===normalizeAnswer(correct))option.classList.add("correct");
    else if(option===button)option.classList.add("wrong");
  });
  const input=document.getElementById("writtenAnswer");if(input)input.disabled=true;
  document.getElementById("confirmAnswer").disabled=true;
  document.getElementById("skipWord").disabled=true;
  persist();
  answerTransitionTimer=setTimeout(advanceStudy,ok?700:1000);
}
document.getElementById("confirmAnswer").addEventListener("click",()=>checkAnswer(document.getElementById("writtenAnswer")?.value.trim()||""));
document.getElementById("skipWord").addEventListener("click",skipCurrentWord);
function skipCurrentWord(){
  if(!session.current||session.answered)return;
  session.current.status="unmemorized";
  persist();
  advanceStudy();
}
function advanceStudy(){
  if(session.completed){goPage("study");return;}
  session.index++;
  if(session.index<session.queue.length)renderQuestion();else finishStudy();
}

function finishStudy(){
  clearTimeout(answerTransitionTimer);
  const mark=document.getElementById("answerMark");mark.className="answer-mark";mark.innerHTML="";
  session.completed=true;
  document.getElementById("progressBar").style.width="100%";
  document.getElementById("questionTypeLabel").textContent="STUDY COMPLETE";
  document.getElementById("questionPrompt").textContent="학습 완료";
  document.getElementById("answerArea").innerHTML="";
  document.getElementById("feedback").textContent="단어 목록에서 암기 상태를 확인할 수 있습니다.";
  
  document.getElementById("confirmAnswer").hidden=true;document.getElementById("skipWord").hidden=true;
}

function renderBackupMeta(){
  const label=appData.restoredFrom?`복원 파일: ${appData.restoredFrom}`:`최초 생성: ${formatDate(appData.createdAt)}`;
  document.getElementById("backupMeta").textContent=label;
}
document.getElementById("backupButton").addEventListener("click",()=>{
  const date=new Date();const pad=n=>String(n).padStart(2,"0");
  const filename=`kotobacho_backup_${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}.json`;
  appData.lastBackupAt=nowISO();persist();
  const blob=new Blob([JSON.stringify(appData,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
  showToast("단어장 백업 파일을 만들었어요.");
});
document.getElementById("restoreInput").addEventListener("change",async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  if(!confirm("현재 단어장을 백업 파일의 내용으로 교체할까요?"))return;
  try{
    const parsed=JSON.parse(await file.text());
    if(!parsed||!Array.isArray(parsed.words)||!parsed.words.every(w=>w.kanji&&w.hiragana&&w.meaning))throw new Error("올바른 단어장 백업 파일이 아닙니다.");
    appData={version:1,createdAt:parsed.createdAt||nowISO(),lastBackupAt:parsed.lastBackupAt||null,restoredFrom:file.name,words:parsed.words.map(w=>({...w,status:w.status==="memorized"?"memorized":"unmemorized"}))};
    persist();showToast("백업 파일을 복원했어요.");
  }catch(err){alert(err.message);}
});

renderWords();renderBackupMeta();

