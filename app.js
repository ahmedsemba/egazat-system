import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, addDoc, getDocs, query, where, orderBy, serverTimestamp, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const $ = (s) => document.querySelector(s);
const orgs = {
  ahl: "مؤسسة أهل البروي",
  ekram: "جمعية إكرام الوالدين"
};
let auth, db, currentUser, activeOrg = null, activeTab = "students";
let firebaseReady = firebaseConfig.apiKey !== "YOUR_API_KEY" && firebaseConfig.projectId !== "YOUR_PROJECT_ID";

const root = $("#app");
function escapeHtml(v="") { return String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function show(message, bad=false) { const box=$("#notice"); if(box){box.textContent=message;box.className=bad?"notice error":"notice";} }
function shell() {
 root.innerHTML = `
 <header class="top"><div><small>منظومة متابعة ومكافآت حلقات التحفيظ</small><h1>🌙 نور القرآن</h1></div><div id="user-area"></div></header>
 <main>
 <section id="login" class="panel"><h2>تسجيل الدخول</h2><p>اختَر الجمعية وأدخل الباسورد فقط.</p>
 <label>الجمعية<select id="org"><option value="ahl">مؤسسة أهل البروي</option><option value="ekram">جمعية إكرام الوالدين</option></select></label>
 <label>الباسورد<input id="password" type="password" autocomplete="current-password" placeholder="اكتب الباسورد"></label>
 <button id="login-btn" class="primary">دخول</button><div id="notice" class="notice"></div>
 </section>
 <section id="workspace" hidden>
 <div class="welcome panel"><div><small>الجمعية الحالية</small><h2 id="org-title"></h2></div><button id="switch-org" class="light">تغيير الجمعية</button></div>
 <nav class="tabs"><button data-tab="students" class="active">الطلبة</button><button data-tab="teachers">المحفظات</button><button data-tab="reports">التقارير</button></nav>
 <div id="content"></div>
 </section>
 <p class="foot">بيانات كل جمعية منفصلة، وتُحفظ سحابياً بعد إعداد Firebase.</p>
 </main>`;
 $("#login-btn").onclick=login;
 $("#switch-org").onclick=()=>{activeOrg=null;$("#workspace").hidden=true;$("#login").hidden=false;};
 document.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{activeTab=b.dataset.tab;renderTab();});
}
async function login(){
 if(!firebaseReady){show("إعدادات Firebase غير مكتملة.",true);return;}
 const password=$("#password").value, org=$("#org").value;
 if(!password){show("اكتب الباسورد للدخول.",true);return;}
 // The email is internal to Firebase Authentication; the user enters a password only.
 const supervisorEmail = org === "ahl"
   ? "ahl-supervisor@tahfez-rewards.firebaseapp.com"
   : "ekram-supervisor@tahfez-rewards.firebaseapp.com";
 try {
  let cred;
  try { cred=await signInWithEmailAndPassword(auth,supervisorEmail,password); }
  catch (supervisorError) {
    cred=await signInWithEmailAndPassword(auth,"admin@tahfez-rewards.firebaseapp.com",password);
  }
  const profileSnap=await getDoc(doc(db,"users",cred.user.uid));
  if(!profileSnap.exists()){await signOut(auth);show("الحساب لم يتم تجهيزه بعد.",true);return;}
  const profile=profileSnap.data();
  if(profile.role!=="admin" && !(profile.role==="supervisor" && (profile.orgIds||[]).includes(org))){
    await signOut(auth);show("هذا الحساب غير مصرح له بدخول الجمعية المختارة.",true);return;
  }
  currentUser=cred.user;activeOrg=org;
  $("#login").hidden=true;$("#workspace").hidden=false;
  $("#org-title").textContent=orgs[org];
  $("#user-area").innerHTML='<button id="logout" class="light">تسجيل الخروج</button>';
  $("#logout").onclick=()=>signOut(auth);
  $("#password").value="";
  renderTab();
 } catch(e){show("الباسورد غير صحيح أو الحساب لم يتم إعداده بعد. ("+(e.code||"خطأ")+")",true);}
}
function periodFields(){
 const y=Array.from({length:26},(_,i)=>2025+i).map(y=>`<option>${y}</option>`).join("");
 const m=["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"].map((m,i)=>`<option value="${i+1}" ${i+1===new Date().getMonth()+1?"selected":""}>${m}</option>`).join("");
 return `<div class="fields"><label>السنة<select id="year">${y}</select></label><label>الشهر<select id="month">${m}</select></label></div>`;
}
function studentsView(){
 return `<section class="panel"><h3>تسجيل مكافأة طالب</h3>${periodFields()}
 <div class="fields"><label>اسم الطالب<input id="student-name" placeholder="اسم الطالب"></label><label>المحفظة<input id="student-teacher" placeholder="اسم المحفظة"></label>
 <label>عدد الأجزاء<input id="parts" type="number" min="0" step="0.5" value="0"></label><label>التقدير<select id="grade"><option>ممتاز</option><option>جيد جداً</option><option>جيد</option><option>مقبول</option></select></label><label>مكافأة الجزء (جنيه)<input id="rate" type="number" min="0" value="0"></label></div>
 <div class="total">إجمالي المكافأة: <strong id="student-total">0</strong> جنيه</div><button id="save-student" class="primary">حفظ تسجيل الطالب</button></section>
 <section class="panel"><h3>كشف الطلبة للشهر</h3><div id="student-list" class="table-wrap">جارٍ التحميل…</div></section>`;
}
function teachersView(){
 return `<section class="panel"><h3>تسجيل مكافأة محفظة</h3>${periodFields()}
 <label>اسم المحفظة<input id="teacher-name" placeholder="اسم المحفظة"></label>
 <div class="fields"><label>عدد ممتاز<input id="excellent-count" type="number" min="0" value="0"></label><label>مبلغ الممتاز (جنيه)<input id="excellent-amount" type="number" min="0" value="0"></label><label>عدد جيد جداً<input id="verygood-count" type="number" min="0" value="0"></label><label>مبلغ جيد جداً (جنيه)<input id="verygood-amount" type="number" min="0" value="0"></label></div>
 <div class="total">إجمالي المحفظة: <strong id="teacher-total">0</strong> جنيه</div><button id="save-teacher" class="primary">حفظ تسجيل المحفظة</button></section>
 <section class="panel"><h3>كشف المحفظات للشهر</h3><div id="teacher-list" class="table-wrap">جارٍ التحميل…</div></section>`;
}
function reportsView(){
 return `<section class="panel"><h3>تقارير المكافآت</h3>${periodFields()}<div class="fields"><label>نوع التقرير<select id="report-type"><option value="students">الطلبة</option><option value="teachers">المحفظات</option></select></label><label>بحث بالاسم (اختياري)<input id="report-name" placeholder="اكتب الاسم"></label></div><button id="run-report" class="primary">عرض التقرير</button><div id="report-result" class="table-wrap"></div></section>`;
}
function renderTab(){
 const c=$("#content");c.innerHTML=activeTab==="students"?studentsView():activeTab==="teachers"?teachersView():reportsView();
 if(activeTab==="students"){
  const calc=()=>$("#student-total").textContent=(Number($("#parts").value||0)*Number($("#rate").value||0)).toFixed(2);
  ["parts","rate"].forEach(id=>$("#"+id).oninput=calc);$("#save-student").onclick=saveStudent;loadList("students");
 }
 if(activeTab==="teachers"){
  const calc=()=>$("#teacher-total").textContent=(Number($("#excellent-amount").value||0)+Number($("#verygood-amount").value||0)).toFixed(2);
  ["excellent-amount","verygood-amount"].forEach(id=>$("#"+id).oninput=calc);$("#save-teacher").onclick=saveTeacher;loadList("teachers");
 }
 if(activeTab==="reports")$("#run-report").onclick=runReport;
}
function baseEntry(){return {year:Number($("#year").value),month:Number($("#month").value),createdAt:serverTimestamp(),createdBy:currentUser.uid};}
function orgCollection(name){return collection(db,"orgs",activeOrg,name);}
async function saveStudent(){
 const name=$("#student-name").value.trim(), parts=Number($("#parts").value), rate=Number($("#rate").value);
 if(!name||parts<0||rate<0){show("أكمل اسم الطالب وتأكد من صحة الأرقام.",true);return;}
 try{await addDoc(orgCollection("studentEntries"),{...baseEntry(),studentName:name,teacherName:$("#student-teacher").value.trim(),parts,grade:$("#grade").value,rate,total:parts*rate});show("تم حفظ تسجيل الطالب.");loadList("students");}
 catch(e){show("لم يتم الحفظ: "+e.message,true);}
}
async function saveTeacher(){
 const name=$("#teacher-name").value.trim(), ec=Number($("#excellent-count").value),ea=Number($("#excellent-amount").value),vc=Number($("#verygood-count").value),va=Number($("#verygood-amount").value);
 if(!name||[ec,ea,vc,va].some(n=>n<0)){show("أكمل اسم المحفظة وتأكد من صحة الأرقام.",true);return;}
 try{await addDoc(orgCollection("teacherEntries"),{...baseEntry(),teacherName:name,excellentCount:ec,excellentAmount:ea,veryGoodCount:vc,veryGoodAmount:va,total:ea+va});show("تم حفظ تسجيل المحفظة.");loadList("teachers");}
 catch(e){show("لم يتم الحفظ: "+e.message,true);}
}
async function monthDocs(kind){
 const coll=kind==="students"?"studentEntries":"teacherEntries";
 const q=query(orgCollection(coll),where("year","==",Number($("#year").value)),where("month","==",Number($("#month").value)),orderBy("createdAt","desc"));
 const snap=await getDocs(q);return snap.docs.map(d=>({id:d.id,...d.data()}));
}
async function loadList(kind){
 const target=$("#"+(kind==="students"?"student":"teacher")+"-list");if(!target)return;
 try{
  const rows=await monthDocs(kind);const sum=rows.reduce((a,r)=>a+Number(r.total||0),0);
  const body=kind==="students"?rows.map(r=>`<tr><td>${escapeHtml(r.studentName)}</td><td>${escapeHtml(r.teacherName||"—")}</td><td>${r.parts}</td><td>${escapeHtml(r.grade)}</td><td>${Number(r.total).toFixed(2)}</td></tr>`).join(""):rows.map(r=>`<tr><td>${escapeHtml(r.teacherName)}</td><td>${r.excellentCount}</td><td>${Number(r.excellentAmount).toFixed(2)}</td><td>${r.veryGoodCount}</td><td>${Number(r.veryGoodAmount).toFixed(2)}</td><td>${Number(r.total).toFixed(2)}</td></tr>`).join("");
  const heads=kind==="students"?"<th>الطالب</th><th>المحفظة</th><th>الأجزاء</th><th>التقدير</th><th>المكافأة</th>":"<th>المحفظة</th><th>ممتاز</th><th>مبلغ ممتاز</th><th>جيد جداً</th><th>مبلغ جيد جداً</th><th>الإجمالي</th>";
  target.innerHTML=`<table><thead><tr>${heads}</tr></thead><tbody>${body||'<tr><td colspan="6">لا توجد تسجيلات لهذا الشهر.</td></tr>'}</tbody><tfoot><tr><th colspan="${kind==="students"?4:5}">الإجمالي</th><th>${sum.toFixed(2)} جنيه</th></tr></tfoot></table>`;
 }catch(e){target.textContent="تعذر تحميل البيانات: "+e.message;}
}
async function runReport(){
 const kind=$("#report-type").value, coll=kind==="students"?"studentEntries":"teacherEntries", name=$("#report-name").value.trim().toLowerCase();
 const target=$("#report-result");target.textContent="جارٍ إعداد التقرير…";
 try{
  const q=query(orgCollection(coll),where("year","==",Number($("#year").value)),where("month","==",Number($("#month").value)));
  const snap=await getDocs(q),rows=snap.docs.map(d=>d.data()).filter(r=>(kind==="students"?r.studentName:r.teacherName).toLowerCase().includes(name));
  const total=rows.reduce((s,r)=>s+Number(r.total||0),0);
  target.innerHTML=`<p>عدد السجلات: <b>${rows.length}</b> — إجمالي المكافآت: <b>${total.toFixed(2)} جنيه</b></p><button class="light" id="print-report">طباعة التقرير</button><div id="print-area"><table><thead><tr><th>الاسم</th><th>السنة</th><th>الشهر</th><th>التقدير / التفاصيل</th><th>الإجمالي</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${escapeHtml(kind==="students"?r.studentName:r.teacherName)}</td><td>${r.year}</td><td>${r.month}</td><td>${escapeHtml(r.grade||("ممتاز: "+r.excellentCount+"، جيد جداً: "+r.veryGoodCount))}</td><td>${Number(r.total).toFixed(2)}</td></tr>`).join("")}</tbody></table></div>`;
  $("#print-report").onclick=()=>window.print();
 }catch(e){target.textContent="تعذر إعداد التقرير: "+e.message;}
}
function start(){
 shell();
 if(firebaseReady){const app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);onAuthStateChanged(auth,u=>{if(!u){currentUser=null;$("#login").hidden=false;$("#workspace").hidden=true;}});}
 else show("الواجهة جاهزة، لكن يلزم إنشاء مشروع Firebase وإضافة بياناته لتفعيل الحسابات والحفظ السحابي.");
}
start();