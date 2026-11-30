const MOA=(function(root){
'use strict';
const C={bg:'#F6F8F7',white:'#FFFFFF',ink:'#1B2B26',muted:'#65756E',line:'#DCE4DF',brand:'#176B58',soft:'#EAF4EF',dark:'#183F35',cream:'#F1EBD9',disabled:'#E5EAE7',faint:'#8A9891',amber:'#986B25'};
const rows={A:[1,2,4,3],B:[2,3,1,4],C:[3,4,2,1],D:[4,1,3,2]};
let seq=0;
const text=(s,size=16,weight=400,color='ink',o={})=>({type:'text',name:o.name||s.slice(0,25),text:s,size,weight,color,...o});
const box=(name,children=[],o={})=>({type:'box',name,children,dir:'v',gap:16,...o});
const row=(name,children=[],o={})=>box(name,children,{dir:'h',align:'center',...o});
const icon=(kind,size=20,color='muted')=>({type:'icon',name:'icon/'+kind,kind,w:size,h:size,color});
const btn=(label,action,variant='primary',w=180,o={})=>row('button/'+label,[text(label,15,700,variant==='primary'?'white':variant==='disabled'?'faint':'ink',{name:'Label'})],{w,h:48,pad:[0,20],justify:'center',radius:10,fill:variant==='primary'?'brand':variant==='disabled'?'disabled':'white',stroke:variant==='outline'?'line':null,reuse:'Button/'+variant+'/'+w,action,...o});
const link=(label,action,o={})=>row('link/'+label,[text(label,14,500,'muted'),icon('chevron',16)],{gap:6,action,...o});
const badge=(label)=>row('badge/'+label,[text(label,12,700,'brand')],{fill:'soft',radius:20,pad:[6,12],gap:0,reuse:'Badge/'+label});
const line=()=>box('divider',[],{h:1,fill:'line',gap:0,fillW:true});
const title=(k,h,d)=>box('page heading',[text(k,12,700,'brand',{tracking:1.6}),text(h,32,700),...(d?[text(d,15,400,'muted',{line:25})]:[])],{gap:10});
const item=(label,value)=>row('info/'+label,[text(label,15,400,'muted'),text(value,16,500)],{fillW:true,justify:'space',pad:[17,0],reuse:'Info/'+label+'/'+value});
const action=(to)=>({type:'goto',to});
const header=()=>row('service header',[
 row('brand',[text('moa',34,700,'brand',{tracking:-2}),text('모아',14,500,'muted')],{gap:12,action:action('home')}),
 row('main menu',[text('둘러보기',15,500),text('시리즈',15,400,'muted'),text('영화',15,400,'muted'),text('내 보관함',15,400,'muted')],{gap:32,fillW:true,pad:[0,36]}),
 row('search',[icon('search',18),text('보고 싶은 콘텐츠 찾기',13,400,'faint')],{w:235,h:40,fill:'bg',radius:22,pad:[0,16],gap:10}),
 row('account menu',[box('avatar',[text('김',13,700,'brand')],{w:32,h:32,fill:'soft',radius:16,align:'center',justify:'center',gap:0}),text('나의 계정',14,500),icon('down',16)],{gap:9,action:action('account')})
],{w:1440,h:88,pad:[0,72],gap:28,fill:'white',reuse:'Header'});
const footer=()=>row('service footer',[
 text('moa',22,700,'muted',{tracking:-1}),text('이용약관    개인정보 처리방침    고객센터',12,400,'muted'),text('© 2026 MOA. All rights reserved.',12,400,'faint')
],{w:1440,h:72,pad:[0,72],gap:32,fill:'white',reuse:'Footer'});
const aside=(active)=>box('account navigation',[
 text('나의 계정',22,700),...['계정 정보','나의 멤버십','결제 수단','알림 설정','시청 기기','고객센터'].map((s,i)=>row('nav/'+s,[text(s,15,s===active?700:400,s===active?'brand':'muted'),...(s===active?[icon('chevron',16,'brand')]:[])],{w:216,h:48,pad:[0,16],fill:s===active?'soft':null,radius:8,justify:'space',gap:0,action:i===0?action('account'):i===1?action('membership'):null,reuse:'Nav/'+s+'/'+(s===active)}))
],{w:216,gap:9,pad:[0,0]});
const screen=(id,name,content,opts={})=>({id,name,kind:opts.kind||'service',width:1440,height:1000,node:box(name,[header(),box('main',[content],{w:1440,h:840,pad:opts.pad||[44,128],align:'center',gap:0,fill:'bg'}),footer()],{w:1440,h:1000,gap:0,fill:'bg'}),...opts});
const accountScreen=(id,name,content)=>screen(id,name,row('account layout',[aside(id==='account'?'계정 정보':'나의 멤버십'),content],{w:1184,gap:64,align:'start'}));
const card=(children,o={})=>box('card',children,{fill:'white',stroke:'line',radius:16,pad:32,gap:20,...o});
const back=(a)=>link('돌아가기',a||{type:'back'},{});
const cancelBody=(h,d,children,backAction)=>box('cancellation body',[back(backAction),title('MEMBERSHIP',h,d),...children],{w:704,gap:28});
const summaryInfo=()=>box('해지 이후 이용 안내',[item('마지막 이용일','2026년 12월 9일'),line(),item('다음 정기 결제','결제되지 않음')],{fill:'bg',radius:12,pad:[4,24],gap:0,fillW:true,reuse:'Summary info'});
const choice=(group,value,label,w=640)=>row('choice/'+group+'/'+value,[icon('circle',20),text(label,16,400)],{w,h:54,pad:[0,18],gap:14,radius:9,fill:'white',stroke:'line',choice:{group,value},action:{type:'choose',group,value},reuse:'Choice/'+w});
const choices={};
function reg(group,values){choices[group]=values.map(String);return group;}
reg('reason',['price','usage','otherService','other']);reg('practice',['bright','dark']);reg('satisfaction',[1,2,3,4,5,6,7]);reg('seq',[1,2,3,4,5,6,7]);reg('lastDate',['dec8','dec9','dec10','unknown']);reg('nextCharge',['yes','no','unknown']);
for(const g of ['needFind','needReason','needOffer','needSummary','needConfirm'])reg(g,['need','revise','unnecessary']);
reg('discomfort',['none','find','reason','offer','summary','confirm']);
const scale=(group,label,lo,hi)=>card([text(label,18,700),row('scale '+group,Array.from({length:7},(_,i)=>row('score/'+group+'/'+(i+1),[text(String(i+1),18,500)],{w:76,h:54,fill:'white',stroke:'line',radius:9,justify:'center',gap:0,choice:{group,value:String(i+1)},action:{type:'choose',group,value:String(i+1)},reuse:'Score'}))),row('scale anchors',[text(lo,12,400,'muted'),text(hi,12,400,'muted')],{fillW:true,justify:'space'})],{w:704,gap:18});
const studyShell=(id,name,k,h,d,children)=>({id,name,kind:'study',width:1440,height:1000,node:box(name,[row('study header',[text('moa',32,700,'brand',{tracking:-2}),text('사용 경험 조사',14,500,'muted')],{w:1440,h:88,pad:[0,72],gap:20,fill:'white'}),box('study main',[title(k,h,d),...children],{w:704,h:852,pad:[24,0],gap:20}),row('study footer',[text('응답은 방금 수행한 과업을 기준으로 작성해 주세요.',12,400,'muted')],{w:1440,h:60,justify:'center'})],{w:1440,h:1000,align:'center',fill:'bg',gap:0})});
const errorNote=()=>box('required message',[text('응답하지 않은 문항을 확인해 주세요.',13,500,'amber')],{visibleIf:'error',gap:0});
const screens=[];
screens.push(screen('home','01 · 홈',box('home contents',[
 row('welcome',[box('welcome words',[text('일상에 즐거움을 모아',14,500,'muted'),text('오늘은 무엇을 볼까요?',32,700)],{gap:9}),badge('모아 플러스 이용 중')],{w:1184,justify:'space'}),
 row('editorial hero',[box('hero copy',[text('MOA ORIGINAL',12,700,'cream',{tracking:2}),text('잠깐의 여유가\n새로운 이야기가 되는 곳',40,700,'white',{line:57}),text('당신의 취향을 채울 이야기들을 만나보세요.',16,400,'cream'),row('hero links',[btn('콘텐츠 둘러보기',null,'outline',180),text('이번 주 새로운 시리즈',13,500,'cream')],{gap:24})],{w:690,gap:22}),box('original artwork',[text('a little\nmore story.',48,700,'dark',{line:53,tracking:-1.5}),text('moa selection / 2026',12,500,'dark')],{w:330,h:290,fill:'cream',radius:140,pad:[52,44],gap:20})],{w:1184,h:360,pad:[32,40],gap:40,fill:'dark',radius:20}),
 row('shelf heading',[text('취향에 맞는 이야기',22,700),link('전체보기',null)],{w:1184,justify:'space'}),
 row('content shelf',[
  ['도시의 작은 쉼표','일상을 여행하는 다큐멘터리','#D6E5DA','CITY / WALK'],['우리의 계절','함께라서 따뜻한 순간들','#E8DECA','OUR / SEASON'],['주말의 발견','새로운 취향을 찾아서','#D4DEE8','WEEKEND / NOTE']
 ].map(([a,b,bg,mark])=>box('content tile',[row('art',[text(mark,25,700,'dark',{tracking:1})],{w:376,h:104,fill:bg,radius:12,pad:24}),text(a,16,700),text(b,13,400,'muted')],{w:376,gap:8})),{gap:28})
],{w:1184,gap:24}),{pad:[32,128]}));
screens.push(accountScreen('account','02 · 나의 계정',box('account content',[
title('MY ACCOUNT','나의 계정','회원 정보와 이용 중인 서비스를 관리하세요.'),
card([row('profile',[box('avatar large',[text('김',28,700,'brand')],{w:72,h:72,fill:'soft',radius:36,align:'center',justify:'center',gap:0}),box('profile name',[text('김모아 님',22,700),text('moa.user@example.com',14,400,'muted')],{gap:6}),badge('이메일 인증 완료')],{gap:24}),line(),item('회원 가입일','2026년 9월 10일')],{w:904}),
row('account cards',[card([text('나의 멤버십',20,700),text('이용 중인 구독과 혜택을 확인하세요.',14,400,'muted'),link('멤버십 관리',action('membership'))],{w:440}),card([text('결제 수단',20,700),text('등록한 결제 수단을 확인하세요.',14,400,'muted'),link('결제 수단 보기',null)],{w:440})],{gap:24}),
card([text('계정 보호',17,700),text('비밀번호 변경    ·    로그인 기기 관리',14,400,'muted')],{w:904,gap:12})
],{w:904,gap:28})));
screens.push(accountScreen('membership','03 · 나의 멤버십',box('membership content',[
title('MY MEMBERSHIP','나의 멤버십','현재 이용 중인 멤버십을 확인하세요.'),
card([row('plan headline',[box('plan title',[text('구독',13,500,'muted'),text('모아 플러스',28,700)],{gap:8}),badge('이용 중')],{fillW:true,justify:'space'}),text('광고 없이 다양한 콘텐츠를 즐기는 나의 멤버십',16,400,'muted'),line(),row('features',['광고 없는 감상','모든 콘텐츠 이용','오프라인 저장'].map(s=>row(s,[icon('check',18,'brand'),text(s,15)],{gap:10})),{gap:32}),row('manage row',[text('나의 구독 정보와 결제 일정을 관리할 수 있어요.',14,400,'muted'),btn('구독 관리',action('manage'),'primary',164)],{fillW:true,justify:'space'})],{w:904,gap:26}),
card([text('멤버십 이용 안내',17,700),text('이용 중인 구독은 결제일마다 자동으로 갱신돼요.\n자세한 내용은 구독 관리에서 확인할 수 있어요.',15,400,'muted',{line:26})],{w:904})
],{w:904,gap:28})));
screens.push(accountScreen('manage','04 · 구독 관리',box('manage content',[
title('SUBSCRIPTION','구독 관리','요금제와 다음 결제 일정을 확인하세요.'),
card([row('plan info',[text('모아 플러스',25,700),badge('이용 중')],{fillW:true,justify:'space'}),box('billing details',[item('현재 요금제','모아 플러스'),line(),item('월 구독료','9,900원'),line(),item('다음 결제일','2026년 12월 10일'),line(),item('결제 수단','등록된 카드 · 1234')],{fillW:true,gap:0}),text('매월 같은 날짜에 정기 결제돼요. 금액은 부가세 포함이에요.',13,400,'muted')],{w:904,gap:20}),
card([row('cancel entry',[box('cancel entry words',[text('구독 해지',18,700),text('더 이상 이용하지 않으시나요?',14,400,'muted')],{gap:8}),btn('구독 해지하기',{type:'beginCancel'},'outline',180)],{fillW:true,justify:'space'})],{w:904}),
back(action('membership'))
],{w:904,gap:28})));
screens.push(screen('reason','05 · 해지 사유 선택',cancelBody('해지 사유를 알려주세요','서비스 개선을 위해 가장 가까운 이유 하나를 선택해 주세요.',[
card([choice('reason','price','가격이 부담돼요'),choice('reason','usage','이용하는 횟수가 적어요'),choice('reason','otherService','다른 서비스를 이용하려고 해요'),choice('reason','other','기타 이유가 있어요')],{w:704,pad:32,gap:12}),
row('reason actions',[text('한 가지를 선택하면 다음으로 이동할 수 있어요.',13,400,'muted'),btn('다음',{type:'reasonNext'},'primary',148,{enabledIf:'reason'})],{w:704,justify:'space'})
],action('manage'))));
screens.push(screen('offers','06 · 유지 대안',cancelBody('다른 이용 방법도 있어요','해지하기 전에 선택할 수 있는 방법을 확인해 보세요.',[
card([row('pause row',[box('pause title',[text('잠시 쉬어가기',21,700),text('한 달 동안 구독을 일시정지할 수 있어요.',15,400,'muted')],{gap:9}),btn('일시정지 안내',action('pause'),'outline',180)],{fillW:true,justify:'space'}),line(),row('plan row',[box('change title',[text('요금제 바꾸기',21,700),text('월 5,900원인 모아 베이직을 확인해 보세요.',15,400,'muted')],{gap:9}),btn('요금제 변경 안내',action('plan'),'outline',180)],{fillW:true,justify:'space'})],{w:704,pad:32,gap:30}),
row('offer actions',[btn('돌아가기',action('reason'),'outline',148),btn('해지 계속하기',action('summary'),'primary',180)],{w:704,justify:'space'})
],action('reason'))));
const summaryContent=()=>cancelBody('해지 후 이용 내용을 확인하세요','아래 내용을 확인한 후 해지를 확정해 주세요.',[
card([row('summary plan',[text('모아 플러스',22,700),badge('월 9,900원')],{fillW:true,justify:'space'}),summaryInfo(),text('마지막 이용일까지 지금처럼 콘텐츠를 이용할 수 있어요.\n다음 정기 결제일부터 구독료가 청구되지 않아요.',15,400,'muted',{line:26})],{w:704,gap:24}),
row('summary actions',[btn('돌아가기',{type:'summaryBack'},'outline',148),btn('해지 확정',{type:'confirm'},'primary',180)],{w:704,justify:'space'})
],{type:'summaryBack'});
screens.push(screen('summary','07 · 해지 결과 요약',summaryContent()));
screens.push(screen('complete','09 · 해지 완료',box('completion',[
box('success mark',[icon('check',32,'brand')],{w:72,h:72,radius:36,fill:'soft',justify:'center',align:'center',gap:0}),
title('MEMBERSHIP','구독 해지가 완료됐어요','2026년 12월 9일까지 모아 플러스를 이용할 수 있어요.'),
card([summaryInfo(),text('언제든 다시 구독할 수 있어요.',14,400,'muted')],{w:704,gap:24}),
row('finish action',[btn('확인',action('survey1'),'primary',180)],{w:704,justify:'end'})
],{w:704,gap:28,pad:[36,0]})));
function modal(id,name,base,heading,body,buttons){
const baseScreen=screens.find(s=>s.id===base);
screens.push({id,name,kind:'modal',base,width:1440,height:1000,node:box(name,[baseScreen.node,box('modal scrim',[card([text('MOA MEMBERSHIP',11,700,'brand',{tracking:1.5}),text(heading,26,700),...body,row('dialog actions',buttons,{fillW:true,justify:'end',gap:12})],{w:560,pad:36,gap:24})],{w:1440,h:1000,fill:'#152B2266',align:'center',justify:'center',gap:0,absolute:true,x:0,y:0,action:action(id)})],{w:1440,h:1000,gap:0,fill:'bg'})});
}
modal('pause','대안 · 일시정지 안내','offers','한 달 쉬어갈 수 있어요',[
text('일시정지하면 한 달 동안 구독료가 청구되지 않고,\n플러스 콘텐츠 이용도 잠시 중단돼요.',15,400,'muted',{line:26}),
box('pause facts',[item('일시정지 기간','2026. 12. 10. — 2027. 1. 9.'),line(),item('자동 재개일','2027년 1월 10일')],{fillW:true,gap:0}),
text('일시정지 기간에는 콘텐츠를 이용할 수 없어요.\n이용 일정을 확인해 주세요.',13,400,'muted',{line:22})
],[btn('돌아가기',action('offers'),'primary',180)]);
modal('plan','대안 · 요금제 변경 안내','offers','모아 베이직을 확인해 보세요',[
text('월 5,900원으로 이용할 수 있는 요금제예요.',15,400,'muted'),
box('basic facts',[item('월 구독료','5,900원'),line(),item('광고','일부 콘텐츠에 광고 포함'),line(),item('오프라인 저장','제공되지 않음')],{fillW:true,gap:0}),
text('현재 구독은 변경되지 않았어요. 돌아가면\n해지 절차를 계속 진행할 수 있어요.',13,400,'muted',{line:22})
],[btn('돌아가기',action('offers'),'primary',180)]);
modal('confirm','08 · 최종 재확인 팝업','summary','구독을 해지할까요?',[
text('해지하면 다음 정기 결제는 진행되지 않아요.\n2026년 12월 9일까지는 계속 이용할 수 있어요.',15,400,'muted',{line:27}),
box('confirmation plan',[text('모아 플러스',16,700),text('월 9,900원',14,400,'muted')],{fill:'bg',radius:10,pad:20,gap:7,fillW:true})
],[btn('돌아가기',action('summary'),'outline',164),btn('해지 확정',action('complete'),'primary',164)]);
screens.push(studyShell('survey1','설문 1 · 만족도와 난이도','사용 경험 조사 · 1 / 3','방금 경험한 절차는 어땠나요?','방금 구독을 해지한 전체 과정을 기준으로 답해 주세요.',[
scale('satisfaction','전반적인 해지 절차에 얼마나 만족하셨나요?','1  매우 불만족','7  매우 만족'),
scale('seq','구독을 해지하는 과업은 얼마나 쉬웠나요?','1  매우 어려웠다','7  매우 쉬웠다'),
errorNote(),row('survey actions',[btn('다음',{type:'surveyNext',require:['satisfaction','seq'],to:'survey2'},'primary',180)],{w:704,justify:'end'})
]));
screens.push(studyShell('survey2','설문 2 · 정보 이해도','사용 경험 조사 · 2 / 3','안내 내용을 어떻게 이해하셨나요?','기억나는 내용을 기준으로 답해 주세요. 모르겠음도 선택할 수 있어요.',[
card([text('모아 플러스를 마지막으로 이용할 수 있는 날은 언제인가요?',17,700),row('date options',[['dec8','12월 8일'],['dec9','12월 9일'],['dec10','12월 10일'],['unknown','모르겠음']].map(([v,l])=>choice('lastDate',v,l,147)),{gap:10})],{w:704,gap:22}),
card([text('다음 정기 결제일에 구독료가 청구되나요?',17,700),...[["yes","청구된다"],["no","청구되지 않는다"],["unknown","모르겠음"]].map(([v,l])=>choice('nextCharge',v,l,640))],{w:704,gap:14}),
errorNote(),row('survey actions',[btn('이전',action('survey1'),'outline',148),btn('다음',{type:'surveyNext',require:['lastDate','nextCharge'],to:'survey3'},'primary',180)],{w:704,justify:'space'})
]));
function needRow(group,label){return row('necessity/'+group,[text(label,14,500,'ink',{w:150}),...[['need','필요하다'],['revise','수정하면 필요하다'],['unnecessary','필요하지 않다']].map(([v,l])=>row('necessity choice',[text(l,12,500)],{w:148,h:42,radius:8,fill:'white',stroke:'line',gap:0,justify:'center',choice:{group,value:v},action:{type:'choose',group,value:v},reuse:'Need choice'}))],{gap:12,visibleCondition:group==='needReason'?'reason':group==='needOffer'?'offer':group==='needConfirm'?'confirm':null});}
screens.push(studyShell('survey3','설문 3 · 화면 필요성','사용 경험 조사 · 3 / 3','어떤 화면이 필요하다고 느끼셨나요?','방금 경험한 화면만 표시됩니다. 각 화면의 필요성을 선택해 주세요.',[
card([needRow('needFind','해지 메뉴 찾아가기'),needRow('needReason','해지 사유 선택'),needRow('needOffer','유지 대안 안내'),needRow('needSummary','해지 결과 요약'),needRow('needConfirm','최종 재확인 팝업')],{w:704,pad:20,gap:12}),
card([text('가장 불편했던 화면은 무엇인가요?',17,700),row('discomfort options',[
 ['none','없음',null],['find','메뉴 탐색',null],['reason','사유 선택','reason'],['offer','유지 대안','offer'],['summary','결과 요약',null],['confirm','재확인','confirm']
].map(([v,l,visibleCondition])=>row('discomfort choice',[text(l,12,500)],{w:96,h:40,fill:'white',stroke:'line',radius:8,justify:'center',gap:0,choice:{group:'discomfort',value:v},action:{type:'choose',group:'discomfort',value:v},visibleCondition,reuse:'Discomfort choice'})),{gap:8}),box('comment field',[text('불편했던 이유나 개선 의견을 적어 주세요. (선택)',13,400,'faint')],{w:640,h:84,pad:16,fill:'bg',stroke:'line',radius:9,input:'comment'})],{w:704,pad:32,gap:16}),
errorNote(),row('survey actions',[btn('이전',action('survey2'),'outline',148),btn('응답 완료',{type:'submit'},'primary',180)],{w:704,justify:'space'})
]));
screens.push(studyShell('task','과업 안내','과업 안내','구독을 해지해 주세요','아래 상황을 읽고 시작해 주세요.',[
card([text('당신은 모아 플러스를 이용하고 있습니다.',21,700),text('최근 서비스를 자주 이용하지 않아 다음 달부터\n구독료를 내지 않으려고 합니다.\n\n홈 화면에서 해지 메뉴를 찾아 구독을 해지해 주세요.',18,400,'ink',{line:32}),text('실제 계정이나 결제 정보는 사용하지 않습니다.',13,400,'muted')],{w:704,pad:36,gap:24}),
row('task start',[btn('과업 시작',action('home'),'primary',180)],{w:704,justify:'end'})
]));
screens.push(studyShell('between','다음 과업 안내','과업 완료','이번 과업을 마쳤어요','다음 과업에서도 같은 상황을 기준으로 구독을 해지해 주세요.',[
card([text('잠시 쉬어가셔도 괜찮아요.',21,700),text('준비가 되면 다음 과업을 시작해 주세요.\n각 과업은 별개의 구독 상태에서 시작합니다.',16,400,'muted',{line:28})],{w:704,pad:36}),
row('next trial',[btn('다음 과업',{type:'nextTrial'},'primary',180)],{w:704,justify:'end'})
]));
screens.push(studyShell('end','실험 종료','조사 완료','모든 과업을 마쳤어요','참여해 주셔서 감사합니다. 진행자의 안내를 기다려 주세요.',[
card([text('여러분의 경험은 더 나은 해지 절차를\n설계하는 데 도움이 됩니다.',23,700,'ink',{line:36})],{w:704,pad:40}),
row('review return',[btn('검토 화면으로',action('review'),'outline',180)],{w:704,justify:'end'})
]));
screens.push(studyShell('practice','연습 · 화면 설정','조작 연습','화면 설정을 골라 주세요','아래에서 한 가지를 선택하고 완료 버튼을 눌러 보세요.',[
card([choice('practice','bright','밝은 화면'),choice('practice','dark','어두운 화면')],{w:704}),
row('practice action',[btn('연습 완료',{type:'surveyNext',require:['practice'],to:'practiceEnd'},'primary',180)],{w:704,justify:'end'}),errorNote()
]));
screens.push(studyShell('practiceEnd','연습 · 완료','연습 완료','조작 연습을 마쳤어요','이제 진행자의 안내에 따라 본 과업을 시작하세요.',[
card([text('각 과업이 끝나면 간단한 설문에 응답합니다.',19,700),text('화면의 문구를 읽고 평소처럼 이용해 주세요.',16,400,'muted')],{w:704}),
row('practice done',[btn('검토 화면으로',action('review'),'primary',180)],{w:704,justify:'end'})
]));
const cdesc=['결과 요약','사유 선택 + 결과 요약','사유 선택 + 유지 대안 + 결과 요약','사유 선택 + 유지 대안 + 결과 요약 + 재확인'];
screens.push({id:'review',name:'00 · 진행자 검토 시작',kind:'review',width:1440,height:1000,node:box('review launcher',[
row('review heading',[box('review intro',[text('MOA / UX STUDY',13,700,'brand',{tracking:2}),text('구독 해지 절차 실험',40,700),text('단계가 더해질 때, 사용 경험은 어떻게 달라질까요?',17,400,'muted')],{gap:13}),badge('진행자·팀 검토용')],{w:1232,justify:'space'}),
row('condition cards',[1,2,3,4].map(c=>card([text('C'+c,32,700,'brand'),text(cdesc[c-1],15,500,'ink',{w:220,line:25}),btn('개별 흐름 확인',{type:'start',condition:c,order:''},'primary',220)],{w:290,h:235,pad:28,gap:22,justify:'space'})),{gap:24}),
box('latin square',[text('균형 라틴방격 · 진행 순서 미리보기',23,700),row('orders',Object.entries(rows).map(([order,cs])=>card([text('순서 '+order,18,700),text(cs.map(c=>'C'+c).join(' → '),14,500,'muted'),btn('순서대로 확인',{type:'start',condition:cs[0],order},'outline',220)],{w:290,pad:28,gap:18})),{gap:24})],{gap:20}),
row('review resources',[btn('조작 연습 보기',action('practice'),'outline',190),btn('웹 구현 인계 메모',action('handoff'),'outline',190),text('참가자에게는 이 화면 대신 배정된 과업 시작 화면을 제공합니다.',14,400,'muted')],{gap:20}),
box('review boundary',[text('설계 시안 / 응답 저장·실제 무작위 배정·시간 및 클릭 로그는 웹사이트에서 구현합니다.',13,500,'muted'),text('기준: 5조 중간점검 피드백 반영 최종종합안 · 1440 × 1000 · 동일 요금/날짜/강조 수준',12,400,'faint')],{gap:8})
],{w:1440,h:1000,pad:[56,104],gap:38,fill:'bg'})});
screens.push({id:'handoff',name:'개발 인계 · 실험 통제와 기록',kind:'review',width:1440,height:1000,node:box('handoff',[
text('MOA / IMPLEMENTATION NOTES',13,700,'brand',{tracking:2}),text('웹 구현에서 연결할 것',38,700),
row('handoff columns',[
card([text('01  조건과 순서',23,700),text('공통 탐색\n홈 → 나의 계정 → 나의 멤버십 → 구독 관리',16,500,'ink',{line:29}),text(cdesc.map((d,i)=>'C'+(i+1)+'  '+d).join('\n'),15,400,'muted',{line:30}),text('A  1 → 2 → 4 → 3\nB  2 → 3 → 1 → 4\nC  3 → 4 → 2 → 1\nD  4 → 1 → 3 → 2',17,500,'brand',{line:30}),text('20명 기준 A~D 각 5개를 섞어 배정.\n피그마 순서 버튼은 검토용이며 무작위 배정하지 않음.',13,400,'muted',{line:23})],{w:394,h:620,gap:22}),
card([text('02  기록과 설문',23,700),text('참가자 코드 · 배정 순서 · 시행 순번\n실제 조건 · 수치 세트 → 동일 시행 ID',16,500,'ink',{line:29}),text('시작: 홈이 처음 표시될 때\n종료: 해지 완료가 처음 표시될 때\n과업 안내와 설문 시간은 완료 시간에서 제외',15,400,'muted',{line:29}),text('화면 진입/이탈, 재방문, 클릭, 뒤로 가기,\n대안 열기, 팝업 복귀를 이벤트로 기록.\n오선택 분류 기준은 팀에서 사전 확정.',15,400,'muted',{line:29}),text('만족도 + SEQ + 이해도 + 화면 필요성\n불편 화면 + 이유를 조건 직후 저장.\n본 화면에 나타난 항목만 질문.',15,400,'muted',{line:29})],{w:394,h:620,gap:24}),
card([text('03  통제와 파일럿',23,700),text('모아 플러스 / 월 9,900원\n다음 결제일 2026. 12. 10.\n마지막 이용일 2026. 12. 9.',16,500,'ink',{line:29}),text('헤더, 여백, 버튼 크기, 색, 문구 동일.\n조건 번호를 서비스 화면에 표시하지 않음.\n대안은 안내 후 원래 절차로 복귀.',15,400,'muted',{line:29}),text('본실험 전 웹에서 확인\n① 배정·조건·설문·로그 ID 일치\n② 뒤로 가기와 대안 복귀\n③ 새로고침과 중복 제출 방지\n④ 참가자 데이터 저장 확인',15,400,'muted',{line:29}),text('추가 개선안은 결과 분석 후 C4를\n비교 기준으로 제작합니다.',13,400,'muted',{line:23})],{w:394,h:620,gap:22})
],{gap:24}),btn('검토 화면으로',action('review'),'outline',190)
],{w:1440,h:1000,pad:[48,104],gap:28,fill:'bg'})});
// Keys permit reproducible target mapping in the native canvas and browser preview.
function walk(n,fn,path='0'){fn(n,path);(n.children||[]).forEach((c,i)=>walk(c,fn,path+'.'+i));}
const displayOrder=['review','handoff','task','home','account','membership','manage','reason','offers','summary','confirm','complete','pause','plan','survey1','survey2','survey3','between','end','practice','practiceEnd'];
const byId=Object.fromEntries(screens.map(s=>[s.id,s]));
function makeState(){return {condition:1,order:'',trial:0,answers:{},error:false,screen:'review'};}
function required(s){return ['needFind','needSummary','discomfort',...(s.condition>=2?['needReason']:[]),...(s.condition>=3?['needOffer']:[]),...(s.condition===4?['needConfirm']:[])];}
function visible(k,s){return k==='reason'?s.condition>=2:k==='offer'?s.condition>=3:k==='confirm'?s.condition===4:true;}
function dispatch(s,a){if(!a)return; s.error=false;
 if(a.type==='goto')s.screen=a.to;
 if(a.type==='choose')s.answers[a.group]=String(a.value);
 if(a.type==='start'){s.condition=a.condition;s.order=a.order;s.trial=0;s.answers={};s.screen='task';}
 if(a.type==='beginCancel')s.screen=s.condition===1?'summary':'reason';
 if(a.type==='reasonNext'){if(s.answers.reason)s.screen=s.condition===2?'summary':'offers';else s.error=true;}
 if(a.type==='summaryBack')s.screen=s.condition===1?'manage':s.condition===2?'reason':'offers';
 if(a.type==='confirm')s.screen=s.condition===4?'confirm':'complete';
 if(a.type==='surveyNext'){if(a.require.every(g=>s.answers[g]))s.screen=a.to;else s.error=true;}
 if(a.type==='submit'){if(required(s).every(g=>s.answers[g]))s.screen=s.order&&s.trial<3?'between':'end';else s.error=true;}
 if(a.type==='nextTrial'){s.trial++;s.condition=rows[s.order][s.trial];s.answers={};s.screen='task';}
}
const api={C,rows,screens,byId,displayOrder,choices,walk,makeState,dispatch,required,visible};
return api;
})(typeof globalThis!=='undefined'?globalThis:this);

const MOA_ICON=(function(root){const paths={
search:'<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/>',
chevron:'<path d="m9 6 6 6-6 6"/>',down:'<path d="m6 9 6 6 6-6"/>',
check:'<path d="m5 12 4 4L19 6"/>',circle:'<circle cx="12" cy="12" r="8"/>'
};function svg(kind,size,color){return '<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="'+color+'" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+(paths[kind]||paths.circle)+'</svg>';}
return svg;
})(typeof globalThis!=='undefined'?globalThis:this);

// Native Figma renderer using Starter-compatible single-action navigation.
figma.showUI(__html__,{width:420,height:480,themeColors:true});
let building=false;
figma.ui.onmessage=async m=>{if(m.type!=='build'||building)return;building=true;try{await createStudy();}catch(e){figma.ui.postMessage({type:'error',text:'생성 중 오류: '+(e&&e.message||String(e))+'\n생성된 새 페이지는 검토용으로 남겨 두었습니다.'});}finally{building=false;}};
async function createStudy(){
 const M=MOA,fonts=await figma.listAvailableFontsAsync();
 const family=['Noto Sans KR','Pretendard','Malgun Gothic'].find(f=>fonts.some(x=>x.fontName.family===f));
 if(!family)throw Error('한글 글꼴 Noto Sans KR 또는 맑은 고딕이 필요합니다.');
 const stylesAvailable=fonts.filter(f=>f.fontName.family===family).map(f=>f.fontName.style);
 const regular={family,style:stylesAvailable.includes('Regular')?'Regular':stylesAvailable[0]},bold={family,style:stylesAvailable.includes('Bold')?'Bold':regular.style},medium={family,style:stylesAvailable.includes('Medium')?'Medium':regular.style};
 await Promise.all([regular,bold,medium].map(f=>figma.loadFontAsync(f)));
 let name='02 · 모아 | 단계별 해지 실험',i=2;const names=figma.root.children.map(p=>p.name);while(names.includes(name))name='02 · 모아 | 단계별 해지 실험 · '+i++;
 const page=figma.createPage();page.name=name;await figma.setCurrentPageAsync(page);
 const prefix='MOA / 2026-11 / ',collection=figma.variables.createVariableCollection(prefix+'Tokens'),primitives=figma.variables.createVariableCollection(prefix+'Primitives');
 const vars={},typeStyles={},components=new Map(),frames={},pending=[],specs=[];let textCount=0;
 function rgb(k){const s=(M.C[k]||k).replace('#','');return{r:parseInt(s.slice(0,2),16)/255,g:parseInt(s.slice(2,4),16)/255,b:parseInt(s.slice(4,6),16)/255};}
 function paint(k){const s=M.C[k]||k;return{type:'SOLID',color:rgb(k),opacity:s.length===9?parseInt(s.slice(7),16)/255:1};}
 page.backgrounds=[paint('#EAF0EC')];
 function variable(c,n,type,value,scopes){const v=figma.variables.createVariable(n,c,type);v.scopes=scopes;v.setValueForMode(c.defaultModeId,value);v.setVariableCodeSyntax('WEB','var(--moa-'+n.replace(/\//g,'-')+')');return v;}
 for(const [k,h]of Object.entries(M.C)){const p=variable(primitives,k,'COLOR',rgb(h),[]);vars[k]=variable(collection,'color/'+k,'COLOR',{type:'VARIABLE_ALIAS',id:p.id},['FRAME_FILL','SHAPE_FILL','TEXT_FILL','STROKE_COLOR']);}
 for(const n of [6,8,9,10,12,14,16,18,20,22,24,26,28,30,32,36,38,40,44,48,52,56,64,72,104,128])vars['space'+n]=variable(collection,'space/'+n,'FLOAT',n,['GAP']);
 for(const n of [8,9,10,12,16,20,22,36,140])vars['radius'+n]=variable(collection,'radius/'+n,'FLOAT',n,['CORNER_RADIUS']);
 function bp(k){return vars[k]?figma.variables.setBoundVariableForPaint(paint(k),'color',vars[k]):paint(k);}
 function bind(n,prop,value,key){if(vars[key])n.setBoundVariable(prop,vars[key]);else n[prop]=value;}
 const font=w=>w>=700?bold:w>=500?medium:regular;
 function textStyle(d){const key=[d.size||16,d.weight||400,d.line||Math.round((d.size||16)*1.48),d.tracking||0].join('/');if(!typeStyles[key]){const t=figma.createTextStyle();t.name=prefix+'Type/'+key;t.fontName=font(d.weight);t.fontSize=d.size||16;t.lineHeight={unit:'PIXELS',value:d.line||Math.round((d.size||16)*1.48)};t.letterSpacing={unit:'PIXELS',value:d.tracking||0};typeStyles[key]=t;}return typeStyles[key];}
 const clone=x=>JSON.parse(JSON.stringify(x));
 function transform(node,c,reason,kind){
  if(node.visibleIf==='error')return null;
  if(node.visibleCondition&&!M.visible(node.visibleCondition,{condition:c}))return null;
  const d={...node};if(node.children)d.children=node.children.map(n=>transform(n,c,reason,kind)).filter(Boolean);
  if(d.choice&&d.choice.group==='reason'&&reason===String(d.choice.value)){d.fill='soft';d.stroke='brand';d.reuse=null;d.children[0].kind='check';d.children[0].color='brand';}
  if(d.enabledIf==='reason'&&!reason){d.action=null;d.opacity=.45;d.reuse=null;}
  if(kind==='review'&&d.action?.type==='start'&&d.action.order){d.action={type:'goto',to:'handoff'};if(d.children?.[0]?.type==='text')d.children[0].text='배정 기준 보기';}
  if(kind==='review'&&d.name==='review boundary'){d.children[0].text='피그마: 조건별 UI 검토 / 웹: 균형 무작위 배정·자동 순서 전환·설문 검증·저장·시간 및 클릭 로그';}
  if(kind==='handoff'&&d.type==='text'&&d.text.includes('피그마 순서 버튼은 검토용'))d.text='20명 기준 A~D 각 5개를 섞어 배정.\n실제 배정·자동 순서 전환은 웹에서 구현.';
  return d;
 }
 // Four independent routes make every branch inspectable without paid prototype variables.
 for(const id of ['review','handoff','practice','practiceEnd'])specs.push({key:id,base:id,c:0,reason:'',node:transform(clone(M.byId[id].node),4,'',id),name:M.byId[id].name});
 for(let c=1;c<=4;c++){
  const ids=['task','home','account','membership','manage',...(c>=2?['reason']:[]),...(c>=3?['offers']:[]),'summary',...(c===4?['confirm']:[]),'complete',...(c>=3?['pause','plan']:[]),'survey1','survey2','survey3','end'];
  for(const id of ids){specs.push({key:'C'+c+'/'+id,base:id,c,reason:'',node:transform(clone(M.byId[id].node),c,'',id),name:'C'+c+' · '+M.byId[id].name});if(id==='reason')for(const r of M.choices.reason)specs.push({key:'C'+c+'/reason/'+r,base:id,c,reason:r,node:transform(clone(M.byId[id].node),c,r,id),name:'C'+c+' · 사유 선택됨 · '+r});}
 }
 function frame(d,comp){const n=comp?figma.createComponent():figma.createFrame();n.name=d.name;n.fills=d.fill?[bp(d.fill)]:[];n.clipsContent=false;n.layoutMode=d.dir==='h'?'HORIZONTAL':'VERTICAL';if(d.w||d.h)n.resize(d.w||100,d.h||100);n.layoutSizingHorizontal=d.w?'FIXED':'HUG';n.layoutSizingVertical=d.h?'FIXED':'HUG';n.primaryAxisAlignItems=d.justify==='space'?'SPACE_BETWEEN':d.justify==='center'?'CENTER':d.justify==='end'?'MAX':'MIN';n.counterAxisAlignItems=d.align==='center'?'CENTER':d.align==='end'?'MAX':'MIN';bind(n,'itemSpacing',d.gap||0,'space'+d.gap);let p=d.pad||0;p=Array.isArray(p)?(p.length===2?[p[0],p[1],p[0],p[1]]:p):[p,p,p,p];for(const [pr,ix]of [['paddingTop',0],['paddingRight',1],['paddingBottom',2],['paddingLeft',3]])bind(n,pr,p[ix],'space'+p[ix]);if(d.radius)for(const r of ['topLeftRadius','topRightRadius','bottomLeftRadius','bottomRightRadius'])bind(n,r,d.radius,'radius'+d.radius);if(d.stroke){n.strokes=[bp(d.stroke)];n.strokeAlign='INSIDE';n.strokeWeight=1;}if(d.opacity!==undefined)n.opacity=d.opacity;return n;}
 function localTarget(spec,id){return ['review','handoff','practice','practiceEnd'].includes(id)?id:'C'+spec.c+'/'+id;}
 function queue(node,d,spec){if(d.action)pending.push({node,action:d.action,spec});}
 const containsAction=d=>Boolean(d.action||(d.children||[]).some(containsAction));
 async function connect(source,action,context){
  try{
   await source.setReactionsAsync([{trigger:{type:'ON_CLICK'},actions:[action]}]);
  }catch(error){
   throw Error(context+' → '+(action.destinationId||action.type)+'\n'+error.message);
  }
 }
 function groupKey(d){if(d.type!=='box')return null;const qs=(d.children||[]).filter(n=>n.choice&&n.choice.group!=='reason');if(qs.length<2)return null;const g=qs[0].choice.group;if(!qs.every(q=>q.choice.group===g))return null;return g;}
 async function group(d,parent,spec,g){
  const values=d.children.filter(n=>n.choice).map(n=>String(n.choice.value));const key='Choice group/'+g+'/'+values.join('-');let set=components.get(key);
  if(!set){const nodes=[];for(const selected of ['',...values]){const t=clone(d);delete t.reuse;t.name='Selected='+(selected||'None');for(const n of t.children){if(n.choice){n.action=null;n.reuse=null;if(String(n.choice.value)===selected){n.fill='soft';n.stroke='brand';}}}const n=await draw(t,page,spec,true,true,true);nodes.push(n);}set=figma.combineAsVariants(nodes,page);set.name=key;set.description='단일 선택. 필수 검증·응답 저장은 웹에서 구현합니다.';components.set(key,set);
   const width=Math.max(...nodes.map(n=>n.width));nodes.forEach((n,j)=>{n.x=24;n.y=24+j*(n.height+28);});set.resize(width+48,Math.max(...nodes.map(n=>n.y+n.height))+24);
   for(const source of nodes)for(let j=0;j<d.children.length;j++){
    const def=d.children[j];if(!def.choice)continue;
    const target=nodes[values.indexOf(String(def.choice.value))+1];
    if(source.id===target.id)continue;
    await connect(source.children[j],{type:'NODE',destinationId:target.id,navigation:'CHANGE_TO',transition:null},spec.name+' / '+g+' / '+source.name+' / '+def.name);
   }
  }
  const ins=set.defaultVariant.createInstance();parent.appendChild(ins);ins.name=d.name;return ins;
 }
 async function override(n,d,spec,bindActions){if(d.type==='text'){n.fontName=font(d.weight);n.characters=d.text;n.fills=[bp(d.color||'ink')];}if(bindActions)queue(n,d,spec);if(d.children&&'children'in n)for(let j=0;j<d.children.length;j++)await override(n.children[j],d.children[j],spec,bindActions);}
 async function draw(d,parent,spec,template=false,asComponent=false,noGroup=false){
  let n;const g=!template&&!noGroup&&groupKey(d);
  if(g)n=await group(d,parent,spec,g);
  else if(d.reuse&&!asComponent&&!(d.children||[]).some(containsAction)){let comp=components.get(d.reuse);if(!comp){comp=await draw(d,page,spec,true,true);comp.description='모아 공통 요소 · '+d.reuse;components.set(d.reuse,comp);}n=comp.createInstance();parent.appendChild(n);n.name=d.name;await override(n,d,spec,!template);}
  else if(d.type==='text'){n=figma.createText();parent.appendChild(n);n.name=d.name;n.fontName=font(d.weight);n.characters=d.text;await n.setTextStyleIdAsync(textStyle(d).id);n.fills=[bp(d.color||'ink')];if(d.w){n.resize(d.w,d.line||24);n.textAutoResize='HEIGHT';}else if('layoutMode'in parent&&parent.layoutMode==='VERTICAL'&&parent.layoutSizingHorizontal!=='HUG'){n.resize(Math.max(1,parent.width-parent.paddingLeft-parent.paddingRight),d.line||24);n.textAutoResize='HEIGHT';n.layoutSizingHorizontal='FILL';}else n.textAutoResize='WIDTH_AND_HEIGHT';textCount++;if(!template)queue(n,d,spec);}
  else if(d.type==='icon'){n=figma.createNodeFromSvg(MOA_ICON(d.kind,d.w,M.C[d.color]||d.color));parent.appendChild(n);n.name=d.name;n.resize(d.w,d.h);}
  else{n=frame(d,asComponent);parent.appendChild(n);for(const child of d.children||[])await draw(child,n,spec,template,false,noGroup);if(!template)queue(n,d,spec);}
  if(parent.type!=='PAGE'&&'layoutMode'in parent&&parent.layoutMode!=='NONE'){if(d.fillW)n.layoutSizingHorizontal='FILL';if(d.absolute){n.layoutPositioning='ABSOLUTE';n.x=d.x||0;n.y=d.y||0;}}return n;
 }
 const rowCounts={0:0,1:0,2:0,3:0,4:0};
 function clearActions(d){delete d.action;for(const child of d.children||[])clearActions(child);}
 for(let j=0;j<specs.length;j++){const spec=specs[j];if(['pause','plan','confirm'].includes(spec.base))clearActions(spec.node.children[0]);figma.ui.postMessage({type:'progress',text:'화면 생성 '+(j+1)+' / '+specs.length+'\n'+spec.name});const n=await draw(spec.node,page,spec);n.name=spec.name;n.resize(1440,1000);n.clipsContent=true;n.x=rowCounts[spec.c]++*1560;n.y=spec.c*1220;frames[spec.key]=n;}
 function nav(key,overlay){if(!frames[key])throw Error('대상 화면 없음: '+key);return{type:'NODE',destinationId:frames[key].id,navigation:overlay?'OVERLAY':'NAVIGATE',transition:null,resetScrollPosition:true,resetInteractiveComponents:false};}
 const nextFor=s=>localTarget(s,s.c===2?'summary':'offers');
 for(const p of pending){const a=p.action,s=p.spec;let x=null;
  if(a.type==='start')x=nav('C'+a.condition+'/task');
  if(a.type==='goto'){
   if(s.base==='offers'&&a.to==='reason')x={type:'BACK'};
   else if(['pause','plan','confirm'].includes(s.base)&&a.to===(s.base==='confirm'?'summary':'offers'))x={type:'CLOSE'};
   else if(['pause','plan','confirm'].includes(a.to)&&a.to!==s.base)x=nav(localTarget(s,a.to),true);
   else if(a.to===s.base&&['pause','plan','confirm'].includes(s.base))continue;
   else x=nav(localTarget(s,a.to));
  }
  if(a.type==='beginCancel')x=nav(localTarget(s,s.c===1?'summary':'reason'));
  if(a.type==='choose'&&a.group==='reason')x=nav('C'+s.c+'/reason/'+a.value);
  if(a.type==='reasonNext'&&s.reason)x=nav(nextFor(s));
  if(a.type==='summaryBack')x={type:'BACK'};
  if(a.type==='confirm')x=nav(localTarget(s,s.c===4?'confirm':'complete'),s.c===4);
  if(a.type==='surveyNext')x=nav(localTarget(s,a.to));
  if(a.type==='submit')x=nav(localTarget(s,'end'));
  if(!x||x.destinationId===frames[s.key].id)continue;
  const target=Object.values(frames).find(frame=>frame.id===x.destinationId);
  await connect(p.node,x,s.name+' / '+p.node.name+(target?' → '+target.name:''));
 }
 let y=0;for(const comp of components.values()){comp.x=-1800;comp.y=y;y+=comp.height+80;}
 page.flowStartingPoints=[{nodeId:frames.review.id,name:'진행자 검토 시작'},...[1,2,3,4].map(c=>({nodeId:frames['C'+c+'/task'].id,name:'C'+c+' · 과업 시작'})),{nodeId:frames.practice.id,name:'조작 연습'}];page.prototypeBackgrounds=[paint('bg')];page.selection=[frames.review];figma.viewport.scrollAndZoomIntoView([frames.review]);
 const audit={pageId:page.id,frames:specs.length,components:components.size,interactions:pending.length,font:family,textCount};console.log('MOA native build',audit);
 figma.ui.postMessage({type:'done',text:specs.length+'개 프레임과 '+components.size+'개 공통 컴포넌트를 만들었습니다.\n\n새 페이지: '+name+'\n진행자 검토 시작을 선택하고 ▶ Present를 눌러 주세요.\n\nStarter 호환 기본 연결입니다. 설문 필수 검증·저장·자동 배정은 웹에서 구현합니다.'});
}
