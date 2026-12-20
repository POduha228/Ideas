/* UI copy only. Project names, document content and filesystem entries stay verbatim. */
(function(){
  const ru=()=> (window.Tabs?.prefs.lang || navigator.language.slice(0,2))==='ru';
  const words=new Map(`Board menu|Меню доски
Boards, files and keyboard shortcuts|Доски, файлы и горячие клавиши
New board|Новая доска
Search canvas|Поиск на доске
Search canvas...|Поиск по доске…
Headings, text and notes — highlighted on the board|Поиск по заголовкам, тексту и стикерам
Clear search|Очистить поиск
Toggle theme|Сменить тему
Switch between light and dark|Светлая или тёмная тема
Minimize|Свернуть
Maximize|Развернуть
Restore down|Восстановить размер
Close window|Закрыть окно
Hold|Удерживать
Select|Выделение
Pick, move and resize objects|Выделяйте, перемещайте и меняйте размеры
Pen|Перо
Draw freehand — hold still to straighten|Задержите перо, чтобы выпрямить линию
Marker|Маркер
Draw bold strokes — hold still to straighten|Задержите маркер, чтобы выпрямить линию
Highlighter|Текстовыделитель
Swipe a soft translucent highlight|Проведите полупрозрачную линию
Text|Текст
Drag corners to scale text or the right edge to wrap lines|Тяните за угол для масштаба, за правый край для переноса
Sticky note|Стикер
Click to drop a pastel note|Щёлкните, чтобы добавить стикер
Shapes|Фигуры
Drag for a rectangle · Shift ellipse · Alt arrow|Прямоугольник · Shift — овал · Alt — стрелка
Arrow|Стрелка
Drag from the tail to the tip · Shift locks the angle|Ведите к острию · Shift фиксирует угол
Image|Изображение
Place an image from a file, drop or paste|Откройте файл, перетащите или вставьте из буфера
Eraser|Ластик
Click or drag across objects to remove them|Проведите по объекту, чтобы удалить его
Hide tools|Скрыть инструменты
Show tools|Показать инструменты
Hide panels|Скрыть панели
Show panels|Показать панели
Layers|Слои
Add layer|Добавить слой
Create a new empty layer|Создать пустой слой
Show layer|Показать слой
Hide layer|Скрыть слой
Lock layer|Заблокировать слой
Unlock layer|Разблокировать слой
Click to make active|Нажмите, чтобы выбрать слой
Locked layer — Click to make active|Слой заблокирован
Rename layer…|Переименовать слой…
Clear layer|Очистить слой
Layer is already empty|Слой уже пуст
Layer cleared — Ctrl+Z to undo|Слой очищен · Ctrl+Z для отмены
This layer is locked or hidden|Слой заблокирован или скрыт
Layer is locked or hidden|Слой заблокирован или скрыт
All layers are hidden or locked|Все слои скрыты или заблокированы
Style|Стиль
Line color|Цвет линии
Width|Толщина
No fill|Без заливки
Mixed|Разные
Change color|Цвет линии
Change width|Толщина
Change fill|Заливка
Fill|Заливка
Text color|Цвет текста
Font|Шрифт
Font family|Шрифт
Choose the typeface for text|Выберите шрифт
Smaller text|Уменьшить текст
Font size|Размер шрифта
8–200 px · Enter to apply|8–200 пкс · Enter для применения
Size presets|Список размеров
Larger text|Увеличить текст
Bold|Полужирный
Make selected text bold|Полужирное начертание
Italic|Курсив
Slant selected text|Наклонное начертание
Underline|Подчёркнутый
Underline selected text|Подчеркнуть выделение
Strikethrough|Зачёркнутый
Align left|По левому краю
Center|По центру
Align right|По правому краю
Opacity|Непрозрачность
Set brush or selection opacity|Непрозрачность кисти или выделения
Thin|Тонкая
Fine stroke width|Тонкий штрих
Medium|Средняя
Balanced stroke width|Средний штрих
Thick|Толстая
Bold stroke width|Широкий штрих
Snap|Сетка
Snap to grid|Привязка к сетке
Align moves and shapes to a 32 px grid|Привязка к сетке с шагом 32 пкс
Zoom out|Уменьшить масштаб
Reset zoom to 100%|Масштаб 100%
Zoom in|Увеличить масштаб
Minimap|Мини-карта
Click or drag to move around the board|Перемещайтесь по доске мышью
Hold to straighten|Задержите для выпрямления
Drag to adjust endpoint|Потяните за конец линии
Autosave failed · Retry|Не удалось сохранить · Повторить
Project library|Библиотека проектов
Settings|Настройки
Brush presets|Наборы кистей
Undo|Отменить
Redo|Повторить
Rename board…|Переименовать доску…
Duplicate board|Создать копию доски
Open board…|Открыть доску…
Save a copy (.json)…|Сохранить копию (.json)…
Export as PNG…|Экспорт в PNG…
Export as PDF…|Экспорт в PDF…
Export selection…|Экспорт выделения…
Toggle grid|Показать или скрыть сетку
Zoom to fit|Вписать доску в окно
Focus mode|Скрыть интерфейс
Keyboard shortcuts…|Горячие клавиши…
Quick tour|Обучение
Keyboard shortcuts|Горячие клавиши
Hold a key to use a tool temporarily. Click the toolbar to keep it selected.|Удерживайте клавишу для временного выбора. Щёлкните на панели для постоянного.
Tools|Инструменты
Canvas & boards|Холст и доски
Hold Space|Зажать пробел
Reset keys|Сбросить
Click a tool key to change it. Keys use the same positions in every layout.|Нажмите на клавишу для замены. Позиции клавиш одинаковы во всех раскладках.
Copy / Cut / Paste|Копировать / Вырезать / Вставить
Duplicate|Создать копию
Delete|Удалить
Paste|Вставить
Select all|Выделить всё
Bold / Italic / Underline|Жирный / Курсив / Подчеркнуть
Text size|Размер текста
Group / Ungroup|Группировка / Разгруппировка
Library / Settings|Проекты / Настройки
Search|Поиск
Pan|Перемещение
Fit board / Actual size|Вписать / Масштаб 100%
New / Close board|Создать / Закрыть доску
Switch board|Сменить доску
Open board|Открыть доску
Save a copy|Сохранить копию
Export PNG|Экспорт PNG
Close board|Закрыть доску
Close tab|Закрыть вкладку
This board will stay in your library. You can reopen it at any time.|Доска останется в библиотеке. Её можно открыть в любой момент.
Close a tab first|Сначала закройте одну из вкладок
New blank board|Новая пустая доска
Cancel|Отмена
Save|Сохранить
Open|Открыть
Replace|Заменить
File name|Имя файла
Quick access|Быстрый доступ
Up one folder|На уровень выше
Export board|Сохранить доску
Choose where to save the .ideas.json file|Выберите папку для файла .ideas.json
Import board|Импорт доски
Pick an .ideas.json board file|Выберите файл .ideas.json
Place an image|Вставить изображение
Pick a PNG, JPG, GIF, WebP or SVG — it is placed where you clicked|Выберите PNG, JPG, GIF, WebP или SVG
Export as PDF|Экспорт в PDF
Export as PNG|Экспорт в PNG
Selected objects|Выделенные объекты
Whole board|Вся доска
Export complete|Экспорт завершён
Export failed|Не удалось экспортировать
Board imported|Доска открыта
Nothing to export yet|Сначала добавьте объекты на доску
Enter a file name|Введите имя файла
That file does not exist|Файл не найден
That file is not an Ideas board|Это не файл доски Ideas
Pick a file or type its name|Выберите файл или введите имя
Edit title|Изменить заголовок
Edit subtitle|Изменить подзаголовок
Edit text|Изменить текст
Fit width to text|Ширина по тексту
Switch to ellipse|Преобразовать в овал
Switch to rectangle|Преобразовать в прямоугольник
Bring to front|На передний план
Send to back|На задний план
Add sticky note here|Добавить стикер
Add text here|Добавить текст
Group|Сгруппировать
Ungroup|Разгруппировать
Grouped|Объекты сгруппированы
Ungrouped|Группа разделена
Select a group|Выберите группу
Select at least two objects|Выделите хотя бы два объекта
Custom color|Свой цвет
Open the color mixer|Открыть палитру
Pick any shade with the color mixer|Выберите оттенок на палитре
Color preview|Образец цвета
Apply|Применить
Recent|Недавние
Dark theme|Тёмная тема
Light theme|Светлая тема
Grid shown|Сетка включена
Grid hidden|Сетка скрыта
Type to search|Начните вводить
Search is case-insensitive|Регистр не учитывается
Find anything on your board|Поиск на доске
Searches heading titles, text on canvas, and notes|Ищите по заголовкам, тексту и стикерам.
as you type. Matches are highlighted on the board.|Совпадения подсветятся на доске.
Search looks through heading titles, text on canvas,|Поиск по заголовкам, тексту и стикерам.
and notes. Try a shorter word or check the spelling.|Сократите запрос или проверьте написание.
Results for|Результаты для
Try:|Например
All|Все
Headings|Заголовки
Notes|Стикеры
Jump|Перейти
Close|Закрыть
Navigate|Навигация
Text on canvas|Текст на холсте
Draw|Рисование
Straighten line|Прямая линия
Add arrow|Стрелка
Add shape|Фигура
Add note|Стикер
Add text|Текст
Move|Перемещение
Resize|Размер
Erase|Ластик
Reshape|Изменение формы
Active board — double-click to rename|Дважды нажмите, чтобы переименовать
Click to switch to this board|Нажмите, чтобы перейти на доску
AI · MCP|ИИ · MCP`.split('\n').map(s=>s.split('|')));
  function t(s){
    if (!ru() || !s) return s;
    if (words.has(s)) return words.get(s);
    return s.replace(/^Close “(.*)”\?$/,'Закрыть «$1»?').replace(/^(Undo|Redo): (.*)$/,(m,a,b)=>t(a)+' · '+t(b))
      .replace(/^(?:Palette color|Color) (\d+)$/,'Цвет $1').replace(/^New board — /,'Новая доска · ')
      .replace(/^Board exported — /,'Доска сохранена · ').replace(/^Drawing on /,'Слой · ')
      .replace(/^No matches for /,'Нет совпадений для ').replace(/^(\d+) results?$/,'Найдено · $1')
      .replace(/^Up to 8 boards.+/,'Открыто 8 досок. Закройте одну из вкладок.')
      .replace(/^(.*) layer (hidden|shown|locked|unlocked)$/,(m,a,k)=>a+' · '+({hidden:'скрыт',shown:'виден',locked:'заблокирован',unlocked:'разблокирован'})[k]);
  }
  const originals=new WeakMap();
  function region(root){
    if(!root)return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const n=walker.currentNode;
      if(n.parentElement.closest('.tab-title,.layer-name,.fb-nm,.fb-crumb,.sp-title,.sp-sub,.ws-project,.ws-main,.ws-nav'))continue;
      const str=originals.get(n)??n.data;
      if (!str.trim())continue;
      if(!originals.has(n))originals.set(n,str);
      const value=str.replace(str.trim(),t(str.trim()));
      if(n.data!==value)n.data=value;
    }
  }
  function apply(){
    document.documentElement.lang=ru()?'ru':'en';
    for(const selector of ['#inspector .insp-head','.insp-title','.insp-lbl','.pill-snap span','#saveWarning','#noFill']){
      document.querySelectorAll(selector).forEach(region);
    }
    U.$('#searchInput').placeholder=t('Search canvas...');
    document.querySelectorAll('#rail .tool,#fmtRow button,#alignRow button').forEach(b=>b.setAttribute('aria-label',t(b.dataset.tip)));
    App.updateStatus();
  }
  window.I18n={ru,t,region,apply};
})();
