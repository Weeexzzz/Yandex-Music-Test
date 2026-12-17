'use strict';

// Shared by the preferences editor, keyboard dispatch and Electron registration.
(() => {
  const groups = [
    ['Воспроизведение', [
      ['play','Играть / пауза','Space','Ctrl+Alt+P'],
      ['prev','Предыдущий трек','Ctrl+Left','Ctrl+Alt+Left'],
      ['next','Следующий трек','Ctrl+Right','Ctrl+Alt+Right'],
      ['backward','Назад на 10 секунд','Left',''],
      ['forward','Вперёд на 10 секунд','Right',''],
      ['shuffle','Перемешивание','',''],
      ['repeat','Режим повтора','','']
    ]],
    ['Звук', [
      ['volumeDown','Тише на 5%','Ctrl+Down',''],
      ['volumeUp','Громче на 5%','Ctrl+Up',''],
      ['mute','Включить / выключить звук','M','']
    ]],
    ['Музыка', [
      ['like','Лайк','',''],
      ['dislike','Дизлайк','',''],
      ['wave','Моя волна','','']
    ]],
    ['Интерфейс', [
      ['search','Поиск','Ctrl+K'],
      ['queue','Очередь',''],
      ['lyrics','Текст песни',''],
      ['fullscreen','Развернуть / свернуть плеер',''],
      ['settings','Настройки',''],
      ['pageBack','Предыдущая страница','Alt+Left'],
      ['pageForward','Следующая страница','Alt+Right']
    ]]
  ];
  const entries = groups.flatMap(([,items])=>items);
  const labels = Object.fromEntries(entries.map(([action,label])=>[action,label]));
  const scopes = ['local','global'];
  function defaults(scope) {
    const index = scope==='global' ? 3 : 2;
    return Object.fromEntries(entries.filter(row=>row[index]!=null).map(row=>[row[0], row[index]]));
  }
  const names = {Left:'←',Right:'→',Up:'↑',Down:'↓',Space:'Пробел',PageUp:'Page Up',PageDown:'Page Down'};
  const codes = {ArrowLeft:'Left',ArrowRight:'Right',ArrowDown:'Down',ArrowUp:'Up',Minus:'-',Equal:'=',Comma:',',Period:'.',Slash:'/',Semicolon:';',BracketLeft:'[',BracketRight:']',Backslash:'\\',Quote:"'",Backquote:'`'};
  const keys = new Set([...Object.values(codes),'Space','Home','End','PageUp','PageDown','Insert','Delete','Enter','Backspace']);
  const isFunction = k=>/^F(?:[1-9]|1\d|2[0-4])$/.test(k);
  const validKey = k=>keys.has(k) || isFunction(k) || /^[A-Z0-9]$/.test(k);
  function format(combo) {
    return combo ? combo.split('+').map(k=>names[k]||k).join(' + ') : '';
  }
  function fromEvent(event) {
    if (event.metaKey) return '';
    const code=event.code || '';
    const key=codes[code] || code.replace(/^(Key|Digit)(?=[A-Z0-9]$)/,'');
    if (!validKey(key)) return '';
    return [event.ctrlKey?'Ctrl':'',event.altKey?'Alt':'',event.shiftKey?'Shift':'',key].filter(Boolean).join('+');
  }
  function problem(combo,scope) {
    if (combo==='') return '';
    if (typeof combo!=='string' || combo.length>30) return 'Неподдерживаемая клавиша';
    const parts=combo.split('+'),key=parts.pop();
    if (!validKey(key) || parts.join('+')!==['Ctrl','Alt','Shift'].filter(x=>parts.includes(x)).join('+') || parts.includes('')) return 'Неподдерживаемая клавиша';
    if (['Alt+F4','Alt+Space','Ctrl+Alt+Delete','Ctrl+R','Ctrl+Shift+R','Ctrl+W','Ctrl+Shift+I'].includes(combo)) return 'Системное сочетание. Выберите другое.';
    if (scope==='global' && !parts.includes('Ctrl') && !parts.includes('Alt') && !isFunction(key)) return 'Для фоновой команды добавьте Ctrl или Alt либо используйте F-клавишу.';
    return '';
  }
  function normalize(input) {
    const out = {};
    for (const scope of scopes) {
      const map=out[scope]=defaults(scope);
      for (const id of Object.keys(map)) {
        const candidate=input?.[scope]?.[id];
        if (typeof candidate==='string' && !problem(candidate,scope)) map[id]=candidate;
      }
    }
    return out;
  }
  function conflict(maps,scope,id,combo) {
    if (!combo) return null;
    for (const which of [scope,...scopes.filter(s=>s!==scope)]) {
      for (const [other,value] of Object.entries(maps[which])) {
        if (other!==id && value===combo) return {scope:which,id:other};
      }
    }
    return null;
  }
  const api = {groups,labels,defaults,normalize,format,problem,fromEvent,conflict};
  if (typeof module!=='undefined' && module.exports) module.exports=api;
  else window.meowHotkeys=api;
})();

