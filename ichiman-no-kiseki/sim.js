// レース計算（作戦・仕掛け・スタミナ・展開）
(function(root){
'use strict';
var DIST=2000, V0=16.7, DT=0.1;
var STYLES=['逃げ','先行','差し','追込'];
var PACE_NAMES=['スロー','平均','ハイ'];
var COL={ // 勝負服の色（走りの絵に合わせる）
  player:['#d8262f','#ffffff'], rival:['#1c2b6b','#f2c12e'],
  kage:['#1f8a4c','#ffffff'], ashige:['#8b4fb3','#f08fc0'], aoge:['#e9f4ff','#58b8e6'], kawarage:['#f08a24','#1a1a1a']
};
var OTHER_NAMES=['ミナトノセイ','ハルカゼタンゴ','ユウヤケノカネ','シラナミコゾウ','モリノコダチ','ヒバナノツバサ','ツキミザカ','カガリビノウタ'];
var COATS=['kage','ashige','aoge','kawarage'];
var JOCKEYS={
  takamori:{name:'鷹森 剛',   costMul:0.96, kickMul:1.00, delay:0,   floor:0.945, grow:0,    judge:12, auto:{style:1,t:0.55}},
  tsukishima:{name:'月島 レイ', costMul:1.00, kickMul:1.07, delay:150, floor:0.945, grow:0,    judge:25, auto:{style:2,t:0.50}},
  murasame:{name:'村雨 勇作',  costMul:1.00, kickMul:1.00, delay:300, floor:0.975, grow:0,    judge:30, auto:{style:2,t:0.70}},
  hoshino:{name:'星野 ひなた', costMul:1.00, kickMul:1.00, delay:300, floor:0.945, grow:0.010,judge:30, auto:{style:1,t:0.50}},
  nameless:{name:'（牧場の騎手）', costMul:1.00, kickMul:1.00, delay:150, floor:0.945, grow:0, judge:45, auto:{style:1,t:0.5}}
};
function mulberry(a){return function(){a|=0;a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}}
function gauss(r){var u=0,v=0;while(!u)u=r();v=r();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
function pick(r,w){var s=0,i;for(i=0;i<w.length;i++)s+=w[i];var x=r()*s;for(i=0;i<w.length;i++){x-=w[i];if(x<0)return i;}return w.length-1;}

// 馬の能力6つ（スピード・スタミナ・瞬発力・勝負根性・気性・賢さ）。合計は30で固定、配分だけが違う
var ABIL_KEYS=['spd','sta','kick','grit','power','wise'];
function makeAbil(r){
  var v=ABIL_KEYS.map(function(){return 5+gauss(r)*1.7;}),i,sum;
  for(var it=0;it<6;it++){sum=v.reduce(function(a,b){return a+b;},0);var d=(30-sum)/6;v=v.map(function(x){return Math.max(1,Math.min(9,x+d));});}
  var o=v.map(Math.round);sum=o.reduce(function(a,b){return a+b;},0);
  while(sum!==30){var k=Math.floor(r()*6);if(sum<30&&o[k]<9){o[k]++;sum++;}else if(sum>30&&o[k]>1){o[k]--;sum--;}}
  var A={};ABIL_KEYS.forEach(function(k,j){A[k]=o[j]*10;});return A;
}
var NEUTRAL={spd:5,sta:5,kick:5,grit:5,power:5,wise:5};
// 表示の能力値（上限なし、50が標準）→ 効き方の点数（1〜9）。大きい値でも効きは頭打ちになり、走りが壊れない
function toPts(v){var e=(v-50)/10;return 5+4*Math.tanh(e/4);}
function ptsOf(abil){var o={};ABIL_KEYS.forEach(function(k){o[k]=toPts(abil[k]);});return o;}
function crowdK(w){return Math.max(.4,Math.min(1.4,1-((w==null?50:w)-50)/100));} // 賢さが高いほど、馬込みでの損が小さい（50→1.0、70→0.8、90→0.6、110以上→0.4）
function eagerProb(w){var k=Math.max(.25,Math.min(1.5,1-((w==null?50:w)-50)/80));return AB.eagerP*k;} // 賢さが高いほど、行きたがりにくい
function setPlayerAbil(field,abil,seed){var P=field.horses.filter(function(h){return h.isPlayer;})[0];
  P.abil={};ABIL_KEYS.forEach(function(k){P.abil[k]=abil[k];});
  var r=mulberry(seed||1);P.eager=(r()<eagerProb(P.abil.wise))?1:0;}
function classify(score){return score<2.5?0:(score<3.9?1:2);}

// ---------- 繁殖：種牡馬の型×母馬のばらつきで、1万頭を作る ----------
var BREED_W={spd:35,sta:25,kick:10,grit:10,power:10,wise:10};
var SIRES=[
 {key:'tetsu',name:'テツノカチドキ',type:'スタミナ・根性型',desc:'最後まで折れずに粘る。逃げ・先行向きの仔が多い。',
  bias:{spd:-3,sta:9,kick:-9,grit:7,power:2,wise:-2},nat:[.40,.40,.15,.05]},
 {key:'ouka',name:'オウカノマイ',type:'バランス型',desc:'どこも崩れにくい。先行・差しで運びやすい仔が多い。',
  bias:{spd:1,sta:4,kick:1,grit:0,power:0,wise:4},nat:[.10,.40,.40,.10]},
 {key:'hayate',name:'ハヤテノツバサ',type:'スピード・瞬発力型',desc:'溜めて、末脚で勝負。差し・追込向きの仔が多い。',
  bias:{spd:8,sta:-7,kick:11,grit:-5,power:2,wise:0},nat:[.03,.17,.45,.35]}
];
// 総合力（貢献度の重みづけ平均）の平均が、どの種牡馬でも同じになるように、偏りを補正する
SIRES.forEach(function(S){var m=0;ABIL_KEYS.forEach(function(k){m+=S.bias[k]*BREED_W[k]/100;});ABIL_KEYS.forEach(function(k){S.bias[k]-=m;});});
var DAM={mean:-4,sdInd:9,sdCom:6,rareP:0.05,rareSd:13};
function breedTotal(A){var t=0;ABIL_KEYS.forEach(function(k){t+=A[k]*BREED_W[k]/100;});return t;}
function breedOne(r,S){
  var q=gauss(r)*(r()<DAM.rareP?DAM.rareSd:DAM.sdCom),A={};
  ABIL_KEYS.forEach(function(k){A[k]=Math.max(5,Math.round(50+S.bias[k]+DAM.mean+q+gauss(r)*DAM.sdInd));});
  var tilt=((A.spd+A.kick)-(A.sta+A.grit))/60,w=S.nat.map(function(b,i){return b*Math.exp(tilt*(i-1.5));});
  return {abil:A,nat:pick(r,w),total:breedTotal(A)};
}
// 1万頭を作って、いちばん総合力の高い1頭（右端）を返す。dist は分布グラフ用の度数
function breed(sireIdx,seed,n){
  n=n||10000;var r=mulberry(seed),S=SIRES[sireIdx],best=null,tot=new Float32Array(n),i,sum=0;
  for(i=0;i<n;i++){var f=breedOne(r,S);tot[i]=f.total;sum+=f.total;if(!best||f.total>best.total)best=f;}
  return {sire:sireIdx,n:n,best:best,tot:tot,mean:sum/n};
}

// 出走馬を作る。mode: 'debut' | 'derby'
var DERBY={opp:0.0028,rival:0.0066,oppSd:0.0027,kd:30};
// 第1弾：脚質の一致・調子・出遅れ・奇策
var MIS=0.0017;      // 得意でない脚質で走る損（脚質1つぶん離れるごとに約0.2秒）
var COND_PER=0.0013; // 調子1段階ぶんの速さ（約0.15秒）
var COND_NAMES={'2':'絶好調','1':'好調','0':'普通','-1':'やや不調','-2':'不調'};
var FRONT_COST=(root.__FC)||[1.2,1.2,1,1]; // 逃げ・先行は、前半(〜1200m)で少しスタミナを多く使う
var LATE_P=0.05;     // 出遅れる確率（損は約0.2〜0.5秒）
var ODD_MIN=4, ODD_P=0.5; // 同じ脚質が4頭以上いると、50%の確率で1頭が隣の脚質に変える（奇策）
// 第2弾：風・馬込み苦手・詰まり・賢さ
var ACC_UP=3.0, ACC_DEC=4.0; // 慣性：1秒あたりの加速・減速の上限(m/s²)
// 第2弾：内外の位置（レーン）。x=0が最内。コーナーでは外を回るほど距離が延びる
var LANE_W=0.6, CORNER_R=127, LANE_MAX=3.5, LAT_V=0.6;
function lapPos(q){return ((q%1800)+1800)%1800;} // コースは1周1,800m。ゴール板は2,000m基準の座標で200mの位置（周回で繰り返す）
function inCorner(q){var p=lapPos(q);return (p>=300&&p<700)||(p>=1300&&p<1700);}
// 馬場：良・稍重・重・不良。重いほど全馬が遅くなり、パワーが高い馬は影響が小さい
var GOING_NAMES=['良','稍重','重','不良'];
var GOING_SLOW=[0,0.0051,0.0128,0.0256]; // 速さの低下（約0／0.6／1.5／3.0秒）
var GOING_POW=0.042;                    // パワー1ptあたりの影響の増減
function goingRoll(r){var x=r();return x<.60?0:(x<.80?1:(x<.95?2:3));}
var WIND_C={back:0.0030,home:0.0050}; // 風1段階ぶんの速さ（向こう正面／直線）
var WIND_SHELTER=[1.0,0.8,0.55,0.4];  // 風の受けやすさ：逃げ>先行>差し>追込
var WIND_NAMES={'-2':'強い追い風','-1':'弱い追い風','0':'ほぼ無風','1':'弱い向かい風','2':'強い向かい風'};
var CROWD_BAD_P=0.2, CROWD_PEN=0.004, BLOCK_MUL=0.93, BLOCK_MAX=1.0;
function windRoll(r){var x=r();return x<.10?-2:(x<.30?-1:(x<.70?0:(x<.90?1:2)));}
function condRoll(r){var x=r();return x<.10?2:(x<.35?1:(x<.70?0:(x<.90?-1:-2)));}
function makeField(mode,playerName,playerStyle,seed){
  var r=mulberry(seed), H=[], i;
  var rivalStyle=pick(r,[0.25,0.35,0.25,0.15]);
  H.push({id:0,name:playerName,isPlayer:true,coat:'player',colors:COL.player,style:playerStyle,ab:(mode==='derby'?0.0062:0.0065),kick:1.0});
  H.push({id:1,name:'アカツキノヤイバ',isRival:true,coat:'rival',colors:COL.rival,style:rivalStyle,
          ab:mode==='derby'?DERBY.rival:0.0030,kick:mode==='derby'?1.05:0.98});
  var names=OTHER_NAMES.slice();
  for(i=0;i<8;i++){
    var ni=Math.floor(r()*names.length), nm=names.splice(ni,1)[0], c=COATS[i%4];
    var st=pick(r,[0.16,0.34,0.30,0.20]);
    H.push({id:2+i,name:nm,coat:c,colors:COL[c],style:st,ab:(mode==='derby'?DERBY.opp:0.0000)+gauss(r)*(mode==='derby'?DERBY.oppSd:0.0027),kick:0.9+r()*0.2});
  }
  // 並び順（馬番）をシャッフル。idは固定
  for(i=H.length-1;i>0;i--){var j=Math.floor(r()*(i+1));var t=H[i];H[i]=H[j];H[j]=t;}
  var CAPC=['#ffffff','#222222','#e0302a','#2f6fe0','#f5d020','#2fa84f','#f28a1c','#f28a1c','#f27fb0','#f27fb0']; // 帽子の色（馬番ごとの標準色）
  for(i=0;i<H.length;i++){H[i].num=i+1;H[i].colors=[CAPC[i%CAPC.length],H[i].colors[1]];}
  // 隠れた「行きたがり」
  H.forEach(function(h){h.abil=makeAbil(r);});
  H.forEach(function(h){h.eager=(r()<eagerProb(h.abil.wise))?1:0;});
  // 得意な脚質(nat)・今日の調子・奇策（別の乱数列を使い、既存の馬の顔ぶれは変えない）
  var r2=mulberry((seed*7919+13)|0);
  H.forEach(function(h){h.nat=h.style;h.odd=false;h.cond=condRoll(r2);if(h.isPlayer)h.cond=((Math.imul(seed|0,-1640531535)>>>0)%10<3)?2:1;}); // 主人公の馬は、好調以上（好調7割・絶好調3割）
  for(var st=0;st<4;st++){
    var grp=H.filter(function(h){return !h.isPlayer&&h.nat===st;});
    if(grp.length>=ODD_MIN&&r2()<ODD_P){
      var oh=grp[Math.floor(r2()*grp.length)],cand=[];if(st>0)cand.push(st-1);if(st<3)cand.push(st+1);
      var cnt=cand.map(function(c){return H.filter(function(x){return !x.isPlayer&&x.nat===c;}).length;});
      var to=cand[0];if(cand.length>1){if(cnt[1]<cnt[0])to=cand[1];else if(cnt[1]===cnt[0]&&r2()<.5)to=cand[1];}
      oh.style=to;oh.odd=true;
    }
  }
  H.forEach(function(h){h.crowdBad=(r2()<CROWD_BAD_P);});
  var wind={back:windRoll(r2),home:windRoll(r2)};
  var going=goingRoll(r2);
  // 展開予想（見えている情報＝得意な脚質だけ）／実際（奇策・行きたがりを含む）
  var sc=0;H.forEach(function(h){if(!h.isPlayer)sc+= h.nat===0?1:(h.nat===1?0.45:0);});
  var pred=classify(sc);
  var sc2=0;H.forEach(function(h){if(!h.isPlayer)sc2+= h.style===0?1:(h.style===1?0.45:0);});
  H.forEach(function(h){if(h.eager&&h.style<=1&&!h.isPlayer)sc2+=0.6;});
  var actual=classify(sc2);
  return {horses:H,predPace:pred,actualPace:actual,frontScore:sc,seed:seed,mode:mode,wind:wind,going:going,dist:(mode==='derby'?2000:1400)};
}

var EARLY=[1.030,1.016,1.000,0.990], MID=[1.006,1.002,0.999,0.994];
var KICKB=[0.050,0.060,0.074,0.088],KP_BACK=[0.55,1,1.15],KP_FRONT=[1.12,1,0.9];
var PACECOST=[[0.72,1,1.15],[0.78,1,1.11],[1.08,1,0.98],[1.16,1,0.96]];
var STYLEMUL=[0.99816,1.00000,1.00367,1.00810];
var CRUISE_COST=0.036, EXP=12;
// 道中は流れに合わせる：差し・追込は、道中の速さに上限（まわりの平均の強さ＋少し）。余った力は、仕掛けたあとの伸びに回る
var BATE_SOFT=(root.__BS!==undefined)?root.__BS:0.7, BATE_RAMP=(root.__BR!==undefined)?root.__BR:60;
var HOLD_TOL=(root.__H&&root.__H.tol!==undefined)?root.__H.tol:0.0010, HOLD_K=(root.__H&&root.__H.k!==undefined)?root.__H.k:0.5, HOLD_REF=0.005, KRAMP=(root.__K&&root.__K.ramp!==undefined)?root.__K.ramp:200, KFLOOR=(root.__K&&root.__K.floor!==undefined)?root.__K.floor:0.2, KMUL=(root.__K&&root.__K.mul!==undefined)?root.__K.mul:1.10, HOLD_LATE=(root.__H&&root.__H.late!==undefined)?root.__H.late:100, HOLD_LATE_MAX=150, HOLD_SAVE=(root.__H&&root.__H.sv!==undefined)?root.__H.sv:0.25;
var AB={spd:0.0018,sta:0.0425,kickP:0.030,kickC:0.0225,grit:0.0018,gritFloor:0.0046,eagerCost:1.3,eagerP:0.15,powSlope:0.0024,slopeBase:0.014,powAccel:0.0014,powDuel:0.0022,wise:0.0006};

// plan: {base:{style,t}, hedge:{style,t}, auto:bool}  t: 0(早め)〜1(ぎりぎりまで溜める)
function kickRemain(t){return 750-500*t;}
// 騎手が考える「最適な仕掛け位置（残りm）」 [脚質][ペース スロー,平均,ハイ]（能力・乱数なしで測った最速の位置）
var OPT=[[840,680,560],[840,700,450],[840,620,540],[840,550,505]];
// プレイヤーの意図 t（0早め〜1遅め、0.5標準）→ 騎手が決める仕掛け位置（残りm）
function jockeyKick(style,pace,t,err,opt,kmax){var m=(opt||OPT)[style][pace]+(0.5-t)*240+err;return Math.max(150,Math.min(kmax||880,m));}
// 距離ごとの設定：基準になる距離ごとに、測った値を持ち、間は補間する
// cr=道中のスタミナ消費の倍率 / staW=スタミナ能力の効き / smul=脚質ごとの速さ(有利不利) / opt=最適な仕掛け位置(残りm)[脚質][スロー,平均,ハイ]
var ANCH=[
 {"d":1000,"cr":1.8129,"staW":0.35,"smul":[0.99851,1,1.0037,1.00917],"opt":[[870,530,320],[810,510,380],[780,470,420],[810,420,390]]},
 {"d":1200,"cr":1.5144,"staW":0.45,"smul":[0.99836,1,1.00384,1.00942],"opt":[[870,590,290],[870,590,440],[840,530,480],[810,480,420]]},
 {"d":1400,"cr":1.2651,"staW":0.55,"smul":[0.99816,1,1.0042,1.00969],"opt":[[870,740,350],[870,720,540],[870,650,570],[810,560,510]]},
 {"d":1600,"cr":1.1773,"staW":0.7,"smul":[0.99821,1,1.00376,1.00887],"opt":[[870,680,300],[870,690,450],[870,620,540],[800,540,510]]},
 {"d":1800,"cr":1.0955,"staW":0.85,"smul":[0.99821,1,1.00359,1.00819],"opt":[[870,630,320],[870,680,410],[870,620,560],[800,540,510]]},
 {"d":2000,"cr":1,"staW":1,"smul":[0.99816,1.0,1.00367,1.0081],"opt":[[840,680,560],[840,700,450],[840,620,540],[840,550,505]]},
 {"d":2400,"cr":0.8671,"staW":1.15,"smul":[0.99815,1,1.00343,1.00752],"opt":[[870,680,350],[870,710,390],[870,650,590],[780,600,540]]},
 {"d":3000,"cr":0.7243,"staW":1.3,"smul":[0.99818,1,1.00314,1.00687],"opt":[[870,650,410],[870,720,320],[870,660,600],[800,650,600]]},
 {"d":3600,"cr":0.6272,"staW":1.4,"smul":[0.99824,1,1.0029,1.00632],"opt":[[870,600,500],[870,690,270],[840,680,630],[780,650,620]]}
];
function lerpA(a,b,t){if(a.length!==undefined)return a.map(function(x,i){return lerpA(x,b[i],t);});return a+(b-a)*t;}
function distParams(dist){
  var A=ANCH.slice().sort(function(x,y){return x.d-y.d;}),lo=A[0],hi=A[A.length-1],i,t=0,P;
  if(dist<=lo.d)P=lo;else if(dist>=hi.d)P=hi;else{for(i=0;i<A.length-1;i++)if(dist>=A[i].d&&dist<=A[i+1].d){lo=A[i];hi=A[i+1];break;}
    t=(dist-lo.d)/(hi.d-lo.d);P={cr:lerpA(lo.cr,hi.cr,t),staW:lerpA(lo.staW,hi.staW,t),smul:lerpA(lo.smul,hi.smul,t),opt:lerpA(lo.opt,hi.opt,t)};}
  return {cc:CRUISE_COST*P.cr,opt:P.opt,smul:P.smul,kmax:880,staW:P.staW};}

function simulate(field,plan,jockeyKey,seed){
  var DIST=field.dist||2000, DP=distParams(DIST), DOFF=2000-DIST, EARLYD=Math.min(600,Math.round(DIST*0.45/50)*50);
  var r=mulberry(seed^0x9e3779b9), H=field.horses, n=H.length, J=JOCKEYS[jockeyKey];
  var pace=(field.forcePace!==undefined?field.forcePace:field.actualPace), hit=(field.actualPace===field.predPace);
  var r3=mulberry((seed^0x51ed270b)|0), r4=mulberry((seed^0x7f4a7c15)|0), clean=!!field.calib;
  var S=H.map(function(h){
    var lt=(r3()<LATE_P)?0.2+0.3*r3():0; if(clean||field.noLate)lt=0;
    var st=h.style,kd,kp=h.kick,A=(field.testAbil&&h.isPlayer)?field.testAbil:(field.calib?NEUTRAL:(h.abil?ptsOf(h.abil):NEUTRAL)),err=0;
    if(h.isPlayer){
      var p=plan.auto?J.auto:plan.base;
      st=p.style;kd=0;kp=1.0*J.kickMul;
      var sd=Math.sqrt(J.judge*J.judge+Math.pow(Math.max(0,8-A.wise)*6,2)); // 騎手の判断のずれ＋馬の聞きやすさ
      err=field.noErr?0:(field.calib&&!field.testAbil?0:gauss(r)*sd);
    }else{
      kd=(field.mode==='derby')?(DP.opt[h.style][field.actualPace]+gauss(r)*DERBY.kd):([250,290,330,370][h.style]+gauss(r)*45);
    }
    kp*=1+(A.kick-5)*AB.kickP;
    return {h:h,d:-V0*lt,late:lt,v:0,stam:100,style:st,kd:kd,kp:kp,ab:h.ab+gauss(r)*0.0006+(A.spd-5)*AB.spd+(clean?0:(h.cond||0)*COND_PER),drift:0,tdone:null,out:false,win:Math.max(2.4,Math.min(5.6,4*(1-0.08*(A.wise-5)))),blkN:0,x:(clean||field.noLane)?0:(h.num-1)*3.2/9,tx:0,decT:0.2,extra:0,wiseA:A.wise,crowdT:0,blkT:0,blkCool:0,blkTot:0,windT:0,
            switched:false,eager:h.eager,costA:1-(A.sta-5)*AB.sta*DP.staW,floorA:(A.grit-5)*AB.gritFloor,gritA:(A.grit-5)*AB.grit,pw:A.power-5,kickAt:null,kickC:1-(A.kick-5)*AB.kickC,loss:(field.calib&&!field.testAbil?0:Math.abs(gauss(r))*Math.max(0,9-A.wise)*AB.wise),err:err,kdLast:0};
  });
  var P=S.filter(function(s){return s.h.isPlayer;})[0];
  var abFlow=0,abN=0;S.forEach(function(s){if(!s.h.isPlayer){abFlow+=s.ab;abN++;}});abFlow=abN?abFlow/abN:0;
  S.forEach(function(s){s.abFlow=abFlow;s.held=0;s.holdSur=0;});
  var path=[],t=0,steps=0,leaderPass=null,doneCount=0;
  var kickStart=new Array(n).fill(null);
  while(steps<Math.max(2000,DIST+500)){
    var snap=new Array(n),i;
    for(i=0;i<n;i++){
      var s=S[i],h=s.h;
      s.drift=field.calib?0:(s.drift*0.97+gauss(r)*0.0004);
      var rem=DIST-s.d, f;
      // 展開が外れたとき、本命から保険へ切り替え
      var style=s.style, kd=s.kd;
      if(h.isPlayer){
        var tI=plan.auto?J.auto.t:plan.base.t;
        if(!plan.auto && !hit && s.d>=EARLYD+J.delay){
          style=plan.hedge.style;tI=plan.hedge.t;
          if(!s.switched){s.switched=true;s.switchD=s.d;}
        }
        var pU=(s.d>=EARLYD+J.delay)?pace:(field.forcePace!==undefined?field.forcePace:field.predPace);
        kd=jockeyKick(style,pU,tI,s.err,DP.opt,DP.kmax);
        if(style>=2&&!clean&&!field.noHold){var surL=Math.max(0,s.ab-(s.abFlow+HOLD_TOL));kd=Math.max(150,kd-Math.min(HOLD_LATE_MAX,HOLD_LATE*surL/HOLD_REF));} // 強いほど、ギリギリまで溜められる
        s.kdLast=kd;
      }
      var paceAdj=(style<=1)?(pace===2?0.006:(pace===0?-0.006:0)):(pace===0?0.002:(pace===2?-0.001:0));
      var eg=(s.eager&&s.d<900)?0.008:0;
      if(s.d<EARLYD) f=EARLY[style]+paceAdj+eg;
      else f=MID[style]+paceAdj*0.45;
      if(h.isPlayer&&s.switched&&s.d<EARLYD+J.delay+1)f=EARLY[plan.base.style]+paceAdj;
      var kicking=(rem<=kd);
      var abUse=s.ab,holdOn=(!clean&&!field.noHold&&style>=2);
      if(holdOn&&!kicking&&s.stam>0){var abCap=s.abFlow+HOLD_TOL;if(s.ab>abCap){abUse=abCap;s.holdSur=s.ab-abCap;s.held+=DT;}}
      if(kicking){
        if(kickStart[i]===null)kickStart[i]=s.d;
        var kb=KICKB[style]*s.kp*(style>=2?KP_BACK[pace]:KP_FRONT[pace])*((holdOn&&s.held>3)?1+HOLD_K*Math.min(2,s.holdSur/HOLD_REF):1); var rp=(KRAMP>0&&!field.noRamp)?Math.min(1,(s.d-kickStart[i])/KRAMP):1; // 仕掛けは、じわじわ加速して、だんだん速くなる
        f=Math.max(f,1+kb*((KRAMP>0&&!field.noRamp)?KMUL*(KFLOOR+(1-KFLOOR)*rp):1));
      }
      if(J.grow&&h.isPlayer&&s.d>DIST-600)f+=J.grow*Math.min(1,(s.d-(DIST-600))/500);
      if(s.stam<=0){
        s.out=true;if(s.outD===undefined)s.outD=s.d;
        var fl=1-(1-((h.isPlayer?J.floor:0.945)+s.floorA))*BATE_SOFT; // バテたときの落ち込みをやわらげる
        var brp=BATE_RAMP>0?Math.min(1,(s.d-s.outD)/BATE_RAMP):1; // ガクッと落ちず、じわっと落ちる
        f=Math.min(f,1)*(1-(1-fl)*brp);
        if(f>1)f=1;
      }
      var gr=(rem<300)?s.gritA:0;
      // パワー：ゴール前の坂（残り約250〜50m）で失速しにくい／仕掛け直後の加速／競り合いでの粘り
      if(rem<=250&&rem>50)gr+=-AB.slopeBase+s.pw*AB.powSlope;
      if(kicking&&kickStart[i]!==null&&s.d-kickStart[i]<120)gr+=s.pw*AB.powAccel;
      if(rem<500){var near=false;for(var jj=0;jj<n;jj++){if(jj!==i&&Math.abs(S[jj].d-s.d)<3){near=true;break;}}if(near)gr+=s.pw*AB.powDuel;}
      // 第2弾：風・馬込み・詰まり
      var wnd=0,cwd=0,gol=0,blocked=false;
      if(!clean&&!field.noGoing&&field.going)gol=GOING_SLOW[field.going]*(1-GOING_POW*s.pw);
      if(!clean){
        if(!field.noWind&&field.wind){var dd0=s.d+DOFF,pp=lapPos(dd0),wl=(pp>=700&&pp<1300)?field.wind.back*WIND_C.back:((pp>=1700||(pp<200&&(dd0<0||dd0>=1800)))?field.wind.home*WIND_C.home:0);wnd=wl*WIND_SHELTER[style];}
        // 内外の位置どり：空いていれば内へ。詰まれば外へ。差し・追込は最後のコーナーで外へ持ち出す
        if(!field.noLane){
          s.tx=s.x; // 既定は今のまま
          s.decT-=DT;
          var wiseP=Math.max(0.5,Math.min(1.0,0.92+0.04*(s.wiseA-5)));
          var laneFree=function(tl){for(var q=0;q<n;q++){if(q===i)continue;if(Math.abs(S[q].d-s.d)<2.4&&Math.abs(S[q].x-tl)<0.8)return false;}return true;};
          var aheadSame=false;for(var q2=0;q2<n;q2++){if(q2===i)continue;var da=S[q2].d-s.d;if(da>0&&da<4&&Math.abs(S[q2].x-s.x)<0.8){aheadSame=true;break;}}
          var ahead8=false;for(var q3=0;q3<n;q3++){if(q3===i)continue;var d8=S[q3].d-s.d;if(d8>0&&d8<8&&Math.abs(S[q3].x-s.x)<0.8){ahead8=true;break;}}
          var wantOut=(style>=2&&ahead8&&rem<=700&&rem>150&&s.x<1.9)||(aheadSame&&kicking&&rem<=450&&rem>30);
          s.canOut=false;var to0=Math.min(LANE_MAX,Math.round(s.x)+1);if(aheadSame&&to0>s.x+0.2&&laneFree(to0))s.canOut=true;
          if(wantOut){var to=Math.min(LANE_MAX,Math.round(s.x)+1);if(to>s.x+0.2&&laneFree(to)&&(aheadSame||s.decT<=0)&&r4()<wiseP+0.3){s.tx=to;}}
          else if(s.decT<=0&&s.x>0.4){var ti=Math.round(s.x)-1;if(ti>=0&&laneFree(ti))s.tx=ti;}
          if(s.goal!==undefined&&s.goal>s.x+0.02&&!wantOut)s.goal=undefined; // 外へ出る理由がなくなったら、動きを止める
          if(s.decT<=0)s.decT=Math.max(0.1,Math.min(0.5,0.3-0.05*(s.wiseA-5)));
          s.holdT=s.holdT||0;
          if(s.tx!==s.x)s.goal=s.tx;
          if(s.goal!==undefined&&Math.abs(s.goal-s.x)>0.02){s.x+=Math.max(-LAT_V*DT,Math.min(LAT_V*DT,s.goal-s.x));}else s.goal=undefined;
          s.x=Math.max(0,Math.min(LANE_MAX,s.x));
        }
        if(!field.noCrowd){
          var nb=0,ah=false;for(var jj2=0;jj2<n;jj2++){if(jj2===i)continue;var dd2=S[jj2].d-s.d,dx2=Math.abs(S[jj2].x-s.x);if(Math.abs(dd2)<s.win&&dx2<=1.6)nb++;if(dd2>0&&dd2<3&&dx2<0.8)ah=true;}
          var crowded=nb>=2;
          if(crowded&&h.crowdBad){cwd=CROWD_PEN*crowdK(h.abil&&h.abil.wise);s.crowdT+=DT;}
          if(s.blkCool>0)s.blkCool-=DT;
          else if(ah&&!s.canOut&&kicking&&rem<=450&&rem>30&&s.blkN<2){
            var mx=Math.max(0.6,Math.min(1.2,BLOCK_MAX-0.08*(s.wiseA-5)));
            s.blkT+=DT;if(s.blkT>mx){s.blkCool=1.5;s.blkT=0;s.blkN++;}else{blocked=true;s.blkTot+=DT;}
          }else s.blkT=Math.max(0,s.blkT-DT);
        }
      }
      if(blocked)f=Math.min(f,1.0);
      var misL=(clean||field.noMis)?0:MIS*Math.abs(style-(h.nat===undefined?style:h.nat));
      var v=V0*(1+abUse+s.drift+gr-s.loss-misL-wnd-cwd-gol)*f*DP.smul[style]*(blocked?BLOCK_MUL:1);
      var mulCost=(h.isPlayer?J.costMul:1)*s.costA*(kicking?s.kickC:1)*((s.eager&&s.d<900)?AB.eagerCost:1)*((s.d<1200)?FRONT_COST[style]:1)*((abUse<s.ab)?1-HOLD_SAVE*Math.min(2,s.holdSur/HOLD_REF):1);
      s.stam-=DP.cc*Math.pow(f,EXP)*mulCost*PACECOST[style][pace]*(v*DT);
      if(!field.calib&&!field.noInertia&&s.vp!==undefined){var dv=v-s.vp;v=s.vp+Math.max(-ACC_DEC*DT,Math.min(ACC_UP*DT,dv));}
      s.vp=v;
      var prev=s.d,adv=v*DT;
      if(!clean&&!field.noLane&&inCorner(s.d+DOFF)){adv=v*DT/(1+s.x*LANE_W/CORNER_R);}
      s.extra+=v*DT-adv;
      s.d+=adv;s.v=v;
      if(s.tdone===null&&s.d>=DIST){s.tdone=t+DT*(DIST-prev)/(s.d-prev);doneCount++;}
      snap[i]={d:s.d,x:s.x,v:v,stam:Math.max(0,s.stam),kick:kicking};
    }
    path.push(snap);
    t+=DT;steps++;
    var lead=0;for(i=0;i<n;i++)if(S[i].d>lead)lead=S[i].d;
    if(lead>=DIST+30&&leaderPass===null)leaderPass=steps;
    if(leaderPass!==null&&((steps>=leaderPass+25&&doneCount>=n)||steps>=leaderPass+120))break; // 全頭のゴールを待つ（最長12秒）
  }
  // 着順
  var order=[];for(var k=0;k<n;k++)order.push(k);
  order.sort(function(a,b){
    var ta=S[a].tdone===null?1e9-S[a].d:S[a].tdone, tb=S[b].tdone===null?1e9-S[b].d:S[b].tdone;return ta-tb;});
  // 先頭が着いた瞬間の2着との距離
  var t1=S[order[0]].tdone, idx1=Math.min(path.length-1,Math.round(t1/DT));
  var gap=DIST-path[idx1][order[1]].d; // m
  var len=gap/2.4;
  return {path:path,order:order,finishT:S.map(function(s){return s.tdone;}),gapM:gap,lengths:len,
          playerIdx:S.indexOf(P),kickStart:kickStart,steps:steps,
          playerOut:P.out,playerStamEnd:path[Math.min(path.length-1,Math.round((P.tdone||t)/DT))][S.indexOf(P)].stam,
          wind:field.wind,going:field.going,playerExtraM:P.extra,playerCrowdBad:P.h.crowdBad,playerCrowdT:P.crowdT,playerBlockT:P.blkTot,playerNat:P.h.nat,playerCond:P.h.cond,playerLate:P.late,oddballs:H.filter(function(h){return h.odd;}).map(function(h){return {name:h.name,from:h.nat,to:h.style};}),
          hit:hit,switched:P.switched,kickTarget:P.kdLast,kickErr:P.err,playerEager:P.eager,playerAbil:P.h.abil,playerHeld:(P.held>3?P.holdSur:0),playerHeldT:P.held,dist:DIST};
}
root.RaceSim={tune:{DERBY:DERBY,AB:AB,STYLEMUL:STYLEMUL,EARLY:EARLY,MID:MID,KICKB:KICKB,KP_BACK:KP_BACK,KP_FRONT:KP_FRONT,PACECOST:PACECOST},simulate:simulate,GOING_NAMES:GOING_NAMES,WIND_NAMES:WIND_NAMES,COND_NAMES:COND_NAMES,condRoll:condRoll,MIS:MIS,setPlayerAbil:setPlayerAbil,toPts:toPts,eagerProb:eagerProb,jockeyKick:jockeyKick,OPT:OPT,makeAbil:makeAbil,breed:breed,SIRES:SIRES,breedTotal:breedTotal,makeField:makeField,JOCKEYS:JOCKEYS,STYLES:STYLES,PACE_NAMES:PACE_NAMES,DIST:DIST,DT:DT,mulberry:mulberry,kickRemain:kickRemain,ANCH:ANCH,distParams:distParams};
})(typeof window!=='undefined'?window:globalThis);
