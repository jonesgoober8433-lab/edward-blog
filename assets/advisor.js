// 人脈管理顧問專區的操作：分頁、複製、引薦表。表單資料只留在畫面上，不上傳、不儲存。
export function wireAdvisor(root){
  function $(id){return root.querySelector('#'+id)}
  function copyText(text, msgEl, ta){
    function fallback(){
      if(ta){ta.hidden=false;ta.value=text;ta.focus();ta.select()}
      var ok=false;try{ok=document.execCommand('copy')}catch(e){}
      msgEl.textContent= ok ? '已複製，打開 LINE 貼給 Edward。' : '自動複製被擋住了，請長按下面的文字自己複製。';
    }
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(function(){msgEl.textContent='已複製，打開 LINE 貼給 Edward。'},fallback);
    } else fallback();
  }
  [].forEach.call(root.querySelectorAll('.tabs button'),function(b){b.onclick=function(){[].forEach.call(root.querySelectorAll('.tabs button'),function(x){var on=x===b;x.setAttribute('aria-selected',on);$(x.dataset.t).hidden=!on})}});
  $('copyIntro').onclick=function(){copyText($('intro').textContent.trim(),$('introMsg'),null)};
  [].forEach.call(root.querySelectorAll('.chip'),function(c){
    c.onclick=function(){c.setAttribute('aria-pressed',c.getAttribute('aria-pressed')==='true'?'false':'true')};
  });
  function picked(group){
    return [].map.call(root.querySelectorAll('.chips[data-group="'+group+'"] .chip[aria-pressed="true"]'),function(c){return c.textContent}).join('、');
  }
  function build(){
    var L=[], v=function(id){return $(id).value.trim()};
    L.push('【轉介紹資訊】'+(v('me')?'介紹人：'+v('me'):''));
    var rows=[['朋友',v('friend')],['性別',v('gender')],['年齡',v('age')],['住哪',v('area')],['工作',v('job')],
      ['個性',picked('個性')],['在煩惱',picked('煩惱')],['家裡狀況',v('family')],['為什麼願意見面',v('why')],
      ['不要碰的話題',v('avoid')],['方便時段',v('time')]];
    rows.forEach(function(r){if(r[1])L.push(r[0]+'：'+r[1])});
    return L.length>1?L.join('\n'):'';
  }
  $('ref').addEventListener('submit',function(e){
    e.preventDefault();
    var t=build();
    if(!t){$('formMsg').textContent='還沒填任何資料，至少填朋友的稱呼和他在煩惱什麼。';return}
    copyText(t,$('formMsg'),$('out'));
  });
  $('sample').onclick=function(){
    var s={me:'小林',friend:'阿哲（範例）',area:'板橋',job:'工程師',family:'已婚、一個小孩',why:'聊到保費越繳越多，想找人看一下（範例）',avoid:'剛被業務煩過，不要一開始就講商品',time:'平日晚上 7 點後'};
    Object.keys(s).forEach(function(k){$(k).value=s[k]});
    $('gender').value='男生';$('age').value='30 幾歲';
    [].forEach.call(root.querySelectorAll('.chip'),function(c){c.setAttribute('aria-pressed',/^(內向|重數字|保單看不懂|小孩教育金)$/.test(c.textContent)?'true':'false')});
    $('formMsg').textContent='這是範例，看完按「清空」再填你朋友的資料。';
  };
  $('clear').onclick=function(){
    $('ref').reset();[].forEach.call(root.querySelectorAll('.chip'),function(c){c.setAttribute('aria-pressed','false')});
    $('out').hidden=true;$('formMsg').textContent='';
  };
}
