
// ПсИУ 3.3.22 XVIII — нормативное ядро встреч Дикой Местности.
// Итерация II.1: таблицы, численность, контекст, базовый реестр статей.
// Книга: «Поиски Славы и Удачи», редакция 3.3.22 XVIII от 19.12.2026.
// Блок подключён к публичному UI через PSIU316.
var PSIU316 = (function () {
    'use strict';

    var VERSION = '3.3.22 XVIII';
    var REVISION = '19.12.2026';
    var SOURCE = 'Поиски Славы и Удачи, редакция 3.3.22 XVIII (19.12.2026)';

    var GROUPS = {
        dragon: 'Драконы',
        peoples: 'Народы, великаны и астральные существа',
        spirits: 'Джинны, демоны и хранители вод',
        groves: 'Обитатели рощ и гор',
        monsters: 'Чудовища',
        elementals: 'Духи',
        beasts: 'Звери Мира',
        humans: 'Люди'
    };

    // ---------- dice ----------

    function RefereeDecision(message, detail) {
        this.name = 'RefereeDecision';
        this.message = message;
        this.detail = detail || null;
        if (Error.captureStackTrace) Error.captureStackTrace(this, RefereeDecision);
    }
    RefereeDecision.prototype = Object.create(Error.prototype);
    RefereeDecision.prototype.constructor = RefereeDecision;

    function assertFace(value, sides) {
        if (typeof value !== 'number' || value !== Math.floor(value) || value < 1 || value > sides) {
            throw new Error('Некорректная грань к' + sides + ': ' + value);
        }
    }

    // Очередь граней — единственный источник случайности для нормативных расчётов.
    // Без аргумента используется Math.random, но тесты всегда передают очередь.
    function createRollSource(faces) {
        var queue = Array.isArray(faces) ? faces.slice() : null;
        var used = 0;
        var log = [];

        function next(sides, purpose) {
            var face;
            if (queue) {
                if (!queue.length) throw new Error('Источник бросков исчерпан: нужен к' + sides + ' (' + (purpose || 'без назначения') + ')');
                face = queue.shift();
                assertFace(face, sides);
            } else {
                face = Math.floor(Math.random() * sides) + 1;
            }
            used++;
            log.push({ sides: sides, face: face, purpose: purpose || null });
            return face;
        }

        return {
            d6: function (purpose) { return next(6, purpose); },
            d3: function (purpose) { return Math.ceil(next(6, purpose) / 2); },
            dN: function (sides, purpose) { return next(sides, purpose); },
            // Книга, «Дракон (Вирм)», «Облик»: к6 с перебросом шестёрки,
            // затем вторая к6: 1–3 — первый результат, 4–6 — плюс 5.
            uniform1to10: function (purpose) {
                var first;
                do { first = next(6, purpose); } while (first === 6);
                var second = next(6, purpose);
                return second <= 3 ? first : first + 5;
            },
            d6n: function (count, purpose) {
                var out = [];
                for (var i = 0; i < count; i++) out.push(next(6, purpose));
                return out;
            },
            d2d6: function (purpose) {
                return next(6, purpose) + next(6, purpose);
            },
            used: function () { return used; },
            remaining: function () { return queue ? queue.length : Infinity; },
            log: function () { return log.slice(); },
            assertExhausted: function () {
                if (queue && queue.length) throw new Error('Остались неиспользованные грани: ' + queue.join(','));
            }
        };
    }

    // Равновероятный выбор допустимого варианта. Книга требует равную
    // вероятность; способ броска — проектное решение (к6, 1–3 / 4–6 и т. п.).
    function chooseUniform(options, rng, purpose) {
        if (options.length === 1) return options[0];
        if (options.length < 1) throw new Error('Нет вариантов для выбора');
        if (options.length > 6) throw new Error('Более шести равновероятных вариантов: ' + options.length);
        // Точное равновесие: грани сверх кратного числу вариантов перебрасываются.
        var limit = options.length * Math.floor(6 / options.length);
        var face;
        do { face = rng.d6(purpose || 'равновероятный выбор'); } while (face > limit);
        return options[(face - 1) % options.length];
    }

    // ---------- population ----------

    function fixed(value) { return { kind: 'fixed', value: value }; }
    function dice(count, die, mult, note) {
        return { kind: 'dice', count: count, die: die, mult: mult || 1, note: note || null };
    }
    function approximate(min, max, note) { return { kind: 'range', min: min, max: max, note: note || null }; }
    function unknown(note) { return { kind: 'unknown', note: note || null }; }
    function complex(text, note) { return { kind: 'complex', text: text, note: note || null }; }

    function describePopulation(model) {
        if (!model) return 'не задана';
        if (model.kind === 'fixed') return String(model.value);
        if (model.kind === 'dice') {
            var label = (model.count > 1 ? model.count : '') + 'к' + model.die;
            if (model.mult > 1) label += '×' + model.mult;
            return label;
        }
        if (model.kind === 'range') return model.min + '–' + model.max + ' (ориентир, решает Рефери)';
        if (model.kind === 'unknown') return 'не задана (решает Рефери)';
        if (model.kind === 'complex') return model.text;
        return 'неизвестная модель';
    }

    // Бросает только явно предписанные кости. Диапазон/неизвестность/сложный
    // состав — решение Рефери, а не повод для скрытого RNG.
    function rollPopulation(model, opts, rng) {
        opts = opts || {};
        if (!model) throw new RefereeDecision('Численность не задана статьёй', null);
        if (model.kind === 'fixed') return { total: model.value, rolls: [], referee: false };
        if (model.kind === 'dice') {
            if (model.die !== 3 && model.die !== 6) throw new Error('Поддерживаются только к6 и к3: ' + model.die);
            var faces = [];
            var sum = 0;
            for (var i = 0; i < model.count; i++) {
                var face = model.die === 3 ? rng.d3('численность') : rng.d6('численность');
                faces.push(face);
                sum += face;
            }
            var total = model.faceMap ? model.faceMap[sum - 1] : sum * (model.mult || 1);
            if (opts.nest && model.nestMultiplier) total *= model.nestMultiplier;
            return { total: total, rolls: faces, referee: false };
        }
        if (model.kind === 'range') throw new RefereeDecision('Численность задана ориентиром: ' + model.min + '–' + model.max, model);
        if (model.kind === 'unknown') throw new RefereeDecision('Численность не задана — решение Рефери', model);
        if (model.kind === 'complex') throw new RefereeDecision('Сложный состав — решение Рефери: ' + model.text, model);
        throw new Error('Неизвестный вид численности: ' + model.kind);
    }

    // ---------- creature registry ----------

    function normWounds(value) {
        if (typeof value === 'number') return { kind: 'fixed', value: value };
        if (Array.isArray(value)) return { kind: 'range', min: value[0], max: value[1] };
        if (value && value.kind) return value;
        return { kind: 'text', text: String(value) };
    }

    function normAttacks(value) {
        if (typeof value === 'number') return { min: value, max: value, text: null };
        if (Array.isArray(value)) return { min: value[0], max: value[1], text: value[2] || null };
        return { min: null, max: null, text: String(value) };
    }

    function normMorale(value) {
        if (value === 'none' || value === null) return { kind: 'none' };
        return { kind: 'value', value: value };
    }

    function normSpeed(value) {
        // Ключи: ground, fly, swim, climb, incorporeal, hover. Значение [шаг, бег].
        var out = {};
        if (!value) return out;
        Object.keys(value).forEach(function (key) {
            var pair = value[key];
            out[key] = Array.isArray(pair)
                ? { walk: pair[0], run: pair.length > 1 ? pair[1] : null }
                : { walk: pair, run: null };
        });
        return out;
    }

    var REGISTRY = {};
    var REGISTRY_LIST = [];

    function defineCreature(id, name, group, wounds, attacks, morale, speed, extra) {
        extra = extra || {};
        if (REGISTRY[id]) throw new Error('Повторный идентификатор статьи: ' + id);
        var entry = {
            id: id,
            name: name,
            group: group,
            source: 'Приложение I. ' + group + '. ' + (extra.articleName || name),
            wounds: normWounds(wounds),
            attacks: normAttacks(attacks),
            morale: normMorale(morale),
            speed: normSpeed(speed),
            number: extra.number || unknown(),
            lairNumber: extra.lairNumber || null,
            lair: extra.lair || null,
            treasure: extra.treasure || null,
            features: extra.features || [],
            behavior: extra.behavior || null,
            parent: extra.parent || null,
            status: extra.status || 'stats-ready',
            requiresLair: extra.requiresLair === true
        };
        REGISTRY[id] = entry;
        REGISTRY_LIST.push(entry);
        return entry;
    }

    var N = function (v) { return unknown(v); };

    // Дополнения XVIII. Пять местных статей не участвуют в общей таблице.
    defineCreature('norggen','Норгген',GROUPS.peoples,2,'—',0,{ground:[6,12]},{
        number:dice(1,6), features:['Ночная семья, знатоки природной магии. Оружия нет.']
    });
    defineCreature('green-hound','Зелёный пёс фэйри',GROUPS.peoples,6,'1 (укус)',2,{ground:[24,48]},{
        number:dice(1,6), features:['Служит эльфам и феям. Выслеживание +2, против врагов фэйри +3.']
    });
    defineCreature('rotting-hound','Гнилой гончий',GROUPS.monsters,3,'1 (укус)',0,{ground:[18,36]},{
        number:{...dice(1,6),faceMap:[2,3,4,5,6,7],min:2,max:7}, features:['Ночью или под землёй. Парализующий яд, хватка на 1 (к6).']
    });
    defineCreature('giant-spider','Паук, гигантский',GROUPS.monsters,5,'1 (укус) или 2 (ногами)',0,{ground:[12,24]},{
        number:dice(1,6), features:['Круговой обзор, подражание, ядовитый укус.']
    });
    defineCreature('asrai','Асраи',GROUPS.spirits,'Особые условия гибели','1 (прикосновение)',0,{swim:[18,36]},{
        number:dice(2,6), features:['Не покидают воду. Прикосновение игнорирует БЗ, рана не заживает естественно.']
    });
    defineCreature('afanc','Афанк',GROUPS.monsters,5,'1 (укус)',0,{ground:[6,12],swim:[24,48]},{
        number:dice(1,6), features:['Невосприимчив к кислотам. Чует троллей, трау и беитиров за 60 м.']
    });
    defineCreature('beithir','Беитир',GROUPS.monsters,10,'1 (укус)',0,{ground:[9,18],swim:[30,60]},{
        number:{...dice(1,6),faceMap:[1,1,1,2,2,2],min:1,max:2}, features:['Электрическая буря. Невосприимчив к жару и холоду.']
    });
    defineCreature('edimmu','Бесплотный эдимму',GROUPS.peoples,6,'1 (прикосновение)','none',{incorporeal:[12,24]},{
        number:dice(1,3), features:['Бесплотный, ненавидит живых.']
    });
    defineCreature('ghost','Призрак',GROUPS.peoples,'—','—','none',{incorporeal:[12,24]},{
        number:fixed(1), features:['Бесплотный. Видим только ночью. На кладбище или месте массовой гибели возможно 2к6.']
    });
    defineCreature('stone-automaton','Каменный автоматон',GROUPS.monsters,5,'1 (два ранения)','none',{ground:6},{
        number:fixed(1), features:['Исполняет приказ. +4 к БЗ, уязвим только для воздействий, разрушающих камень.']
    });
    defineCreature('barrow-dead','Курганный мертвец',GROUPS.monsters,11,'1 (оружие или прикосновение)','none',{ground:[12,24]},{
        number:dice(1,3), features:['Могильный холод в 3 м. Спасбросок 8+ или одно ранение без БЗ.']
    });
    defineCreature('animated-dead','Оживлённый мертвец',GROUPS.monsters,3,'1 (руками или оружием)','none',{ground:6},{
        number:dice(2,6), features:['Служит Заклинателю Тьмы, не устаёт. Снаряжение определяет Рефери.']
    });

    // --- Драконы ---
    defineCreature('dragon', 'Дракон (вирм)', GROUPS.dragon, '8–14 (по возрасту и величине)', '1–3 (когти, укус)', 0, {}, {
        status: 'pending-special',
        number: fixed(1),
        features: ['возраст', 'величина', 'облик', 'дыхание', 'магия', 'интересы', 'клад'],
        behavior: 'Логово и состояние определяются по статье; II.3.',
        lair: 'По таблице логова (II.3).',
        treasure: 'По возрастной ступени и интересам (II.3).'
    });
    defineCreature('dragon-great', 'Дракон (великий вирм)', GROUPS.dragon, '8–14 (по возрасту и величине)', '1–3 (когти, укус)', 0, {}, {
        status: 'pending-special',
        number: fixed(1),
        parent: 'dragon',
        articleName: 'Дракон (Вирм)',
        features: ['великий по таблицам; категория уточняется у автора'],
        behavior: 'См. «Дракон (Вирм)»; результат «великий вирм» не является отдельным видом.'
    });

    // --- Народы, великаны и астральные существа ---
    defineCreature('anakim', 'Анаким', GROUPS.peoples, 15, 3, 1, { ground: [21, 42] }, {
        number: fixed(1),
        features: ['удар отбрасывает', 'врождённая магия Тьмы при Уме 10+', 'ПН 18', 'железо наносит двойные ранения'],
        behavior: 'Воинственен; при виде трау и троллей обычно нападает.',
        lair: 'Замок; 2к6 грифонов, к6 постоянных чар Тьмы.',
        treasure: 'Клад вирма 20-й ступени с интересом «Любовь» (II.3).',
        lairNumber: dice(2, 6, 1, 'грифоны в замке')
    });
    defineCreature('astral-corpse', 'Астральный труп', GROUPS.peoples, 3, '1 (прикосновение)', 'none', { incorporeal: [12, 24] }, {
        number: N('призыв; число определяет Рефери'),
        features: ['бесплотный', 'невосприимчив к Ослаблению', 'ранит только магия или зачарованное оружие'],
        behavior: 'Стремится овладеть живым человеком.'
    });
    defineCreature('alv', 'Альв', GROUPS.peoples, 5, 4, 2, { ground: [15, 30] }, {
        number: N('призыв: один или трое'),
        features: ['+2 к спасброскам против Чар', 'физическое тело только ночью, 6 раундов'],
        behavior: 'Дух-воин Иномирья; нейтрален.'
    });
    defineCreature('bugbear', 'Багбир', GROUPS.peoples, 4, 2, -1, { ground: [15, 30] }, {
        number: dice(2, 6),
        features: ['железо наносит двойные ранения', '−1 к спасброску против Жгучего света'],
        behavior: 'Охотится на людей; при их превосходстве следит за отрядом.',
        lair: 'В гоблинском логове не менее 15 багбиров.',
        status: 'procedures-ready'
    });
    defineCreature('will-o-wisp', 'Блуждающий огонёк', GROUPS.peoples, [3, 4], '—', -2, { hover: [12, 24] }, {
        number: fixed(1)
    });
    defineCreature('goblin', 'Гоблин', GROUPS.peoples, [1, 2], 1, -1, { ground: [9, 18] }, {
        number: dice(5, 6),
        features: ['железо наносит двойные ранения', 'избегает дневного света', 'видит в темноте', 'боится железа'],
        behavior: 'Нападает при превосходстве не менее 3:2; иначе слежка на 1–3 (к6), сбор к3 дня.',
        lair: 'В логове к6×30 гоблинов, 1/5 в кожаных доспехах, один король, не менее 15 багбиров.',
        lairNumber: dice(1, 6, 30),
        treasure: 'К6 бронзовых; в доспехе 10–100 бронзовых; король 10–100 золотых и к3 украшения; в логове удвоение.',
        status: 'procedures-ready'
    });
    defineCreature('dwarf', 'Дварф', GROUPS.peoples, 3, '1 (по оружию)', 0, { ground: [9, 18] }, {
        number: complex('Состав и численность по статье «Дварф» (II.4)'),
        features: ['железо не наносит двойных ранений', 'видит в темноте как человек в сумерках'],
        behavior: 'Нападает на гоблинов и всякого, кто препятствует.',
        status: 'procedures-ready'
    });
    defineCreature('ogre', 'Огр', GROUPS.peoples, 9, '2 (кулаки) или 1 (бревно)', -1, { ground: [15, 30] }, {
        number: complex('Вне логова по статье; в логове 11–20 огров'),
        lair: 'В логове 11–20 огров.'
    });
    defineCreature('changeling', 'Подменыш', GROUPS.peoples, 5, 1, 0, { ground: [12, 24] }, {
        number: fixed(1)
    });
    defineCreature('trau', 'Трау', GROUPS.peoples, 12, 2, 1, { ground: [18, 36] }, {
        number: complex('Поодиночке или парами; трое — два взрослых и детёныш (9 ранений)'),
        lair: 'Пещеры в горах и на морском берегу.'
    });

    defineCreature('troll', 'Тролль', GROUPS.peoples, 6, 1, 1, { ground: [15, 30] }, {
        number: complex('Тип отряда по статье «Тролль» (II.4)'),
        features: ['рядовой: дубина или каменный топор, без доспеха', 'без предводителя Мораль не проверяет'],
        behavior: 'Охотится, совершает набеги; состав зависит от типа отряда.',
        lair: 'На 1 (к6) — пещерный комплекс; в логове к6 огров и 2 трау.',
        treasure: '1–10 бронзовых у рядового; остальное по ролям.',
        status: 'procedures-ready'
    });
    defineCreature('troll-lord', 'Тролль-владыка', GROUPS.peoples, 4, 2, 1, { ground: [15, 30] }, {
        number: complex('Входит в отряды по статье «Тролль»'),
        features: ['оружие и доспех из цветного металла'],
        parent: 'troll',
        status: 'procedures-ready'
    });
    defineCreature('troll-king', 'Король троллей', GROUPS.peoples, 6, 3, 2, { ground: [15, 30] }, {
        number: complex('Один на отряд; по усмотрению Рефери'),
        features: ['зачарованные оружие и доспех'],
        parent: 'troll',
        status: 'procedures-ready'
    });
    defineCreature('troll-horse', 'Конь троллей', GROUPS.peoples, 13, '2 (копыта)', 0, { ground: [18, 36] }, {
        number: N('по усмотрению Рефери'),
        features: ['избегает дневного света'],
        status: 'procedures-ready'
    });
    defineCreature('tengu', 'Тэнгу', GROUPS.peoples, 3, [1, 2, 'копьё или короткий лук'], 1, { ground: [12, 24], fly: [36, 72] }, {
        number: complex('Дозор 1–10; подкрепление 11–20, всего к6 отрядов'),
        features: ['ястребиное зрение', 'кожаный доспех', '+1 к БА с копьём и коротким луком'],
        behavior: 'Дозор; подкрепления каждые три минуты.',
        lair: 'Город на деревьях, 40–400 воинов.'
    });
    defineCreature('fairy', 'Фея', GROUPS.peoples, 1, '1 (маленький лук)', 0, { ground: [9, 18], fly: [18, 36] }, {
        number: N(),
        features: ['невидимость по желанию', 'первое ранение в ближнем бою от крупного существа убивает'],
        behavior: 'Редко нападает без причины; похищает детей.',
        status: 'procedures-ready'
    });
    defineCreature('dark-elf', 'Чёрный эльф (свартальв)', GROUPS.peoples, 3, '1 (по оружию)', 0, { ground: [12, 24] }, {
        number: approximate(3, 30, 'вне логова'),
        lairNumber: approximate(30, 180, 'в логове'),
        features: ['железо наносит двойные ранения', 'солнечный свет превращает в камень'],
        behavior: 'Ложный проводник; засада по статье.',
        lair: 'По образцу гоблинского пещерного комплекса; 1/10 в кольчугах.',
        status: 'procedures-ready'
    });
    defineCreature('elf', 'Эльф', GROUPS.peoples, 3, '1 (лук или клинок)', 0, { ground: [15, 30] }, {
        number: complex('Состав и численность по статье «Эльф» (II.4)'),
        features: ['вооружены луками и мечами'],
        behavior: 'Обычно враждебны к людям; в пределах 10 гексов от замка возможен конный отряд.',
        status: 'procedures-ready'
    });
    defineCreature('elf-horse', 'Эльфийский конь', GROUPS.peoples, 5, '1 (копыта)', -1, { ground: [48, 96] }, {
        number: N(),
        status: 'procedures-ready'
    });

    // --- Джинны, демоны и хранители вод ---
    defineCreature('al', 'Ал', GROUPS.spirits, 3, 1, 0, { ground: [12, 24] }, {
        number: N(),
        treasure: 'Нет'
    });
    defineCreature('ghoul', 'Гуль', GROUPS.spirits, 3, '4 (когти)', -1, { ground: [12, 24] }, {
        number: fixed(1),
        lairNumber: approximate(20, 120, 'в пустынном логове'),
        features: ['пять раз в сутки принимает облик человека'],
        behavior: 'В пустыне заманивает путников.',
        lair: 'В пустыне на 4–5 (2к6) — пещера или нора с 20–120 гулями.',
        treasure: 'У каждого к6 бронзовых; в логове клад джинна 1-й ступени.'
    });
    defineCreature('djinn', 'Джинн', GROUPS.spirits, 5, '2 (оружие или вихрь)', 'none', { ground: [15, 30], fly: [48, 96] }, {
        number: approximate(1,6,'На 1 (к6) встречаются к6 джиннов, иначе один.'),
        lair: 'В лесу или на болоте на 4–5 (2к6).',
        treasure: 'Клад джинна (основа 1-й ступени).'
    });
    defineCreature('ifrit', 'Ифрит', GROUPS.spirits, 9, 6, 'none', { ground: [21, 42], fly: [72, 144] }, {
        number: fixed(1),
        lair: 'Пещера только в пустыне; вход защищают 5–10 постоянных чар.',
        treasure: 'Клад джинна с множителем заточения (II.4).'
    });
    defineCreature('naga', 'Нага', GROUPS.spirits, 5, '4 (укусы)', 'none', { ground: [9, 18], swim: [12, 24] }, {
        number: fixed(1),
        lairNumber: dice(1, 6),
        features: ['яд: доза на каждые два ранения', 'самоцвет во лбу'],
        behavior: 'Обычно миролюбива; разгневанная мстительна.',
        lair: 'На берегу тихого озера или бухты на 11–12 (2к6) — подводный дворец с к6 нагами.',
        treasure: 'Самоцвет 1000 серебряных за ранение; по кладу джинна на нагу во дворце.'
    });
    defineCreature('rakshasa', 'Ракшас', GROUPS.spirits, 3, '2 (ядовитые ногти)', -1, { ground: [12, 24] }, {
        number: dice(1, 6),
        features: ['смена облика до четырёх раз в сутки'],
        behavior: 'Всегда враждебен людям.',
        lair: 'На 11–12 (2к6) в логове втрое больше; хозяин вдвое крупнее (6 ранений).'
    });
    defineCreature('tigbanua', 'Тигбануа', GROUPS.spirits, 3, '2 (когти)', 1, { ground: [15, 30] }, {
        number: dice(2, 6),
        features: ['засада 1–3 (к6); кошачьи предупреждают о засаде'],
        treasure: 'Нет'
    });

    // --- Обитатели рощ и гор ---
    defineCreature('hamadryad', 'Гамадриада', GROUPS.groves, '— (жизнь заключена в дубе)', '—', 'none', { ground: [12, 24] }, {
        number: dice(1, 6, 1, 'дубы в роще'),
        features: ['невосприимчива к Ослаблению', 'гибель дуба или разлука более часа убивает'],
        lair: 'Роща: в пределах 30 м к6 дубов.'
    });
    defineCreature('dryad', 'Дриада', GROUPS.groves, 3, '—', 0, { ground: [12, 24] }, {
        number: dice(1, 6),
        features: ['в родном лесу +2 к уклонению', 'очарование мужчин'],
        lair: 'Роща; возможны спутники: воин (4–5) или к6 сатиров (2–7).',
        treasure: 'На 8+ (2к6) два броска по таблице сокровищ.'
    });
    defineCreature('unicorn', 'Единорог', GROUPS.groves, '2–6 (по виду)', '1–3 (по виду)', 0, {}, {
        number: fixed(1),
        articleName: 'Единорог',
        features: ['по умолчанию конеподобный', 'рог-аликорн'],
        status: 'pending-special',
        note: 'Формы: козлоподобный, конеподобный, Ктесия, орикс.'
    });
    defineCreature('unicorn-goat', 'Единорог (козлоподобный)', GROUPS.groves, 2, '1 (рог)', 0, { ground: [30, 60] }, { number: fixed(1), parent: 'unicorn' });
    defineCreature('unicorn-horse', 'Единорог (конеподобный)', GROUPS.groves, 5, '3 (рог, два копыта)', 0, { ground: [60, 120] }, { number: fixed(1), parent: 'unicorn' });
    defineCreature('unicorn-ktesias', 'Единорог Ктесия', GROUPS.groves, 6, '2 (рог, топтание)', 0, { ground: [30, 60] }, { number: fixed(1), parent: 'unicorn' });
    defineCreature('unicorn-oryx', 'Единорог (орикс)', GROUPS.groves, 3, '1 (рог)', 0, { ground: [45, 90] }, { number: fixed(1), parent: 'unicorn' });
    defineCreature('centaur', 'Кентавр', GROUPS.groves, 6, '1 (оружие или копыта)', 0, { ground: [21, 42] }, {
        number: complex('Стойбище: мужчины, женщины и дети; по статье'),
        lair: 'Стойбище.'
    });
    defineCreature('leshy', 'Леший', GROUPS.groves, [9, 11], [2, 12], 'none', { ground: [15, 30] }, {
        number: N(),
        features: ['скорость по текущему облику']
    });
    defineCreature('minotaur', 'Минотавр', GROUPS.groves, 8, '2 (рога и кулаки)', -1, { ground: [15, 30] }, {
        number: N(),
        lair: 'Лес, горы или рукотворный лабиринт.'
    });
    defineCreature('nymph', 'Нимфа (нереида, ореада или наяда)', GROUPS.groves, 3, '—', 'none', { ground: [12, 24] }, {
        number: dice(1, 3),
        features: ['невосприимчива к Ослаблению', 'смена облика до десяти раз в сутки'],
        behavior: 'Никогда не нападает первой; зовёт смертных.',
        lair: 'Свои владения; нереиды — подводные замки.',
        treasure: 'На 7–8 (2к6) три броска по таблице сокровищ (один раз за встречу).'
    });
    defineCreature('nymph-nereid', 'Нимфа (нереида)', GROUPS.groves, 3, '—', 'none', { ground: [12, 24], swim: [12, 24] }, {
        number: fixed(1),
        parent: 'nymph',
        lair: 'Подводный замок; вне замка одна, без спутников.'
    });
    defineCreature('nymph-oread', 'Нимфа (ореада)', GROUPS.groves, 3, '—', 'none', { ground: [12, 24] }, { number: dice(1, 3), parent: 'nymph' });
    defineCreature('nymph-naiad', 'Нимфа (наяда)', GROUPS.groves, 3, '—', 'none', { ground: [12, 24], swim: [12, 24] }, { number: dice(1, 3), parent: 'nymph' });
    defineCreature('satyr', 'Сатир', GROUPS.groves, 2, '1 (рога)', 0, { ground: [18, 36] }, {
        number: fixed(1),
        features: ['свирель: спасбросок против Чар стоимостью 2'],
        behavior: 'Сторонится людей; если не удалось уклониться — играет на свирели.'
    });
    defineCreature('cyclops', 'Циклоп', GROUPS.groves, 18, '2 (дубина) или 1 (валун)', 'none', { ground: [21, 42] }, {
        number: fixed(1),
        features: ['дубина отбрасывает', 'валун 6–36 м'],
        lair: 'Пещера; стадо 10–100 овец.',
        treasure: 'Два броска по таблице сокровищ; овцы по 3 серебряных.'
    });

    // --- Чудовища ---
    defineCreature('aspidochelone', 'Аспидохелон', GROUPS.monsters, [12, 14], '4 (укус, удары лапами)', 'none', { ground: [3, 6], swim: [6, 12] }, { number: fixed(1) });
    defineCreature('vampire', 'Вампир', GROUPS.monsters, [5, 6], '1 (укус или удар)', 'none', { ground: [12, 24] }, {
        number: N(),
        features: ['в человеческом облике скорость 12/24; в остальных — по таблице']
    });
    defineCreature('basilisk', 'Василиск', GROUPS.monsters, 3, '1 (прикосновение)', 'none', { ground: [12, 24] }, { number: fixed(1) });
    defineCreature('hydra', 'Гидра', GROUPS.monsters, '1 за голову, 2 за центральную', 'по числу голов, один БА на цель', 'none', { ground: [12, 24] }, {
        number: fixed(1),
        requiresLair: true,
        features: ['только логово', 'девять голов', 'центральная голова бессмертна', 'невосприимчива к Ослаблению'],
        behavior: 'Нападает на всякого, кто приблизится к логову на 30 м.',
        lair: 'Логово в пустынях, горах и лесах.',
        status: 'pending-special'
    });
    defineCreature('hippogriff', 'Гиппогриф', GROUPS.monsters, 5, '2 (клюв и копыта)', 0, { ground: [18, 36], fly: [27, 54] }, {
        number: dice(1, 6),
        treasure: 'Нет'
    });
    defineCreature('griffin', 'Грифон', GROUPS.monsters, 6, '3 (клюв и два когтя)', 0, { ground: [18, 36], fly: [36, 72] }, {
        number: Object.assign(dice(1, 3), { nestMultiplier: 2 }),
        features: ['в лесах и горах на 7–8 (2к6) гнездо, число удваивается'],
        behavior: 'Всегда нападает на конные отряды; иначе на 7+ (2к6).',
        lair: 'Гнездо в горах у входа в рудник; добыча на к6 бросков по таблице сокровищ.',
        treasure: 'Гнездо: к6 бросков по таблице сокровищ.'
    });
    defineCreature('hydra-spawn', 'Дети гидры', GROUPS.monsters, '2 (обездвиживание)', '1 (меч)', 'none', { ground: [15, 30] }, {
        number: complex('Число посеянных зубов'),
        features: ['неуничтожимы обычным оружием', 'гибнут по условиям статьи'],
        treasure: 'Нет'
    });
    defineCreature('ceryneian-hind', 'Керинейская лань', GROUPS.monsters, 5, '1 (рога)', -1, { ground: [36, 72] }, { number: fixed(1) });
    defineCreature('lycanthrope', 'Ликантроп', GROUPS.monsters, 'по облику', 'по облику', 'none', { ground: [12, 24] }, {
        number: approximate(1, 20, 'поодиночке или стаями до двадцати взрослых'),
        features: ['обычное оружие наносит половину ранений', 'полные ранения — серебро и особые наконечники'],
        behavior: 'Оборотень; облик сохраняет ранения.',
        lair: 'На 11–12 (2к6) в логове, по 10–100 бронзовых на каждого.',
        treasure: 'Логово: 10–100 бронзовых на каждого.'
    });
    defineCreature('lycanthrope-human', 'Ликантроп (человек)', GROUPS.monsters, 'по Чертам', 'по оружию и подготовке', 'none', { ground: [12, 24] }, { number: N('по облику и статье'), parent: 'lycanthrope' });
    defineCreature('lycanthrope-wolf', 'Ликантроп (волк)', GROUPS.monsters, [1, 2], '1 (укус)', 'none', { ground: [18, 36] }, { number: N('по статье'), parent: 'lycanthrope' });
    defineCreature('lycanthrope-bear', 'Ликантроп (медведь)', GROUPS.monsters, 6, '2 (лапа и укус)', 'none', { ground: [18, 36] }, { number: N('по статье'), parent: 'lycanthrope' });
    defineCreature('lycanthrope-lion', 'Ликантроп (лев)', GROUPS.monsters, 4, '3 (укус и два когтя)', 'none', { ground: [18, 36] }, { number: N('по статье'), parent: 'lycanthrope' });
    defineCreature('sea-serpent', 'Морской змей', GROUPS.monsters, '5–6 малый / 9–11 обычный / 12–14 исполинский', '1 (укус)', 0, { swim: [30, 60] }, {
        number: fixed(1),
        features: ['встречается поодиночке', 'величина по к6 в море'],
        status: 'pending-special'
    });
    defineCreature('sea-serpent-small', 'Морской змей (малый)', GROUPS.monsters, [5, 6], '1 (укус)', 0, { swim: [30, 60] }, { number: fixed(1), parent: 'sea-serpent' });
    defineCreature('sea-serpent-common', 'Морской змей (обычный)', GROUPS.monsters, [9, 11], '1 (укус)', 0, { swim: [30, 60] }, { number: fixed(1), parent: 'sea-serpent' });
    defineCreature('sea-serpent-giant', 'Морской змей (исполинский)', GROUPS.monsters, [12, 14], '1 (укус)', 0, { swim: [30, 60] }, { number: fixed(1), parent: 'sea-serpent' });
    defineCreature('nemean-lion', 'Немейский лев', GROUPS.monsters, 6, '3 (укус и два когтя)', 'none', { ground: [21, 42] }, {
        number: fixed(1),
        features: ['ранит только зачарованное оружие или магия', '+1 к БЗ против зачарованного оружия', '+3 к спасброскам против Чар']
    });
    defineCreature('roc', 'Рух', GROUPS.monsters, '15 (самка), 18 (самец)', '3 (клюв и два когтя)', 0, { ground: [6, 12], fly: [120, 240] }, {
        number: N(),
        lair: 'Гнездо в горах или на высоком плато пустыни.'
    });
    defineCreature('roc-female', 'Рух (самка)', GROUPS.monsters, 15, '3 (клюв и два когтя)', 0, { ground: [6, 12], fly: [120, 240] }, { number: N(), parent: 'roc' });
    defineCreature('roc-male', 'Рух (самец)', GROUPS.monsters, 18, '3 (клюв и два когтя)', 0, { ground: [6, 12], fly: [120, 240] }, { number: N(), parent: 'roc' });
    defineCreature('stymphalian-bird', 'Стимфалийская птица', GROUPS.monsters, 2, '1 (перо-дротик)', -1, { ground: [6, 12], swim: [6, 12], fly: [42, 84] }, { number: N() });
    defineCreature('sphinx', 'Сфинкс', GROUPS.monsters, 3, '3 (укус и два когтя)', 0, { ground: [18, 36] }, {
        number: fixed(1),
        features: ['с человеческой головой; загадка'],
        lair: 'Проход в пустыне или горах.',
        treasure: 'На 4–5 (2к6) один бросок по таблице сокровищ.'
    });
    defineCreature('sphinx-beast', 'Сфинкс со звериной головой', GROUPS.monsters, 4, '3 (укус и два когтя)', 0, { ground: [18, 36] }, {
        number: dice(1, 6),
        parent: 'sphinx',
        features: ['голова барана (1–3 к6) или ястреба (4–6 к6)', 'всегда нападает на нейтральные отряды и Свет']
    });
    defineCreature('chimera', 'Химера', GROUPS.monsters, 8, 'до 3 (по одной на голову)', 0, { ground: [18, 36], fly: [36, 72] }, {
        number: fixed(1),
        features: ['три головы', 'козлиная голова выдыхает пламя 15 м / 45°']
    });

    // --- Духи ---
    defineCreature('aitvaras', 'Айтварас', GROUPS.elementals, 3, '1 (клюв)', -2, { ground: [6, 12], fly: [60, 120] }, {
        number: fixed(1),
        lair: 'Дом хозяина.'
    });
    defineCreature('salamander', 'Саламандра (малый дух огня)', GROUPS.elementals, 3, '2 (прикосновения)', 'none', { ground: [18, 36] }, {
        number: N('призыв'), features: ['невосприимчива к Ослаблению', 'поджигает даже сырые дрова'],
        status: 'pending-special'
    });
    defineCreature('magma-lizard', 'Магмовый ящер (большой дух огня)', GROUPS.elementals, 6, 'жаром', 'none', { ground: [18, 36] }, { number: N('призыв'), status: 'pending-special' });
    defineCreature('sylph', 'Сильф (малый дух воздуха)', GROUPS.elementals, 3, '2 (удары воздухом)', 'none', { fly: [36, 72] }, { number: N('призыв'), status: 'pending-special' });
    defineCreature('thunderbird', 'Громовая птица (большой дух воздуха)', GROUPS.elementals, 6, 'бурей', 'none', { fly: [36, 72] }, { number: N('призыв'), status: 'pending-special' });
    defineCreature('undine', 'Ундина (малый дух воды)', GROUPS.elementals, 3, '2 (удары)', 'none', { ground: [12, 24], swim: [12, 24] }, { number: N('призыв'), status: 'pending-special' });
    defineCreature('kin-mymidon', 'Кин-мирмид (большой дух воды)', GROUPS.elementals, 6, 'водой в радиусе 6 м', 'none', { ground: [12, 24], swim: [12, 24] }, { number: N('призыв'), status: 'pending-special' });
    defineCreature('gnome', 'Гном (малый дух земли)', GROUPS.elementals, '3 (9 в облике огра)', '2', 'none', { ground: [9, 18] }, { number: N('призыв'), status: 'pending-special' });
    defineCreature('son-of-gaia', 'Сын Геи (большой дух земли)', GROUPS.elementals, 12, 'сотрясением земли в радиусе 3 м', 'none', { ground: [9, 18] }, { number: N('призыв'), status: 'pending-special' });
    defineCreature('etetraum', 'Этетраум (малый дух Астрала)', GROUPS.elementals, [3, 4], 'искажением эфира', 'none', { ground: [15, 30] }, { number: N('призыв'), status: 'pending-special' });
    defineCreature('astral-well', 'Астральный колодец (большой дух Астрала)', GROUPS.elementals, 'бестелесен', 'переносом в Астрал', 'none', { ground: [6, 12] }, { number: N('призыв'), status: 'pending-special' });

    // --- Звери Мира ---
    defineCreature('wolf', 'Волк', GROUPS.beasts, [1, 2], '1 (укус)', -1, { ground: [18, 36] }, {
        number: approximate(2, 20, 'стая'),
        behavior: 'Сытая стая уходит, если оставить путь к отступлению.'
    });
    defineCreature('viper', 'Гадюка', GROUPS.beasts, 1, '1 (укус)', 'none', { ground: [3, 6], swim: [3, 6] }, {
        number: dice(2, 6),
        features: ['яд', 'застигнутая врасплох попадает автоматически'],
        behavior: 'Уползает при возможности.'
    });
    defineCreature('hippocamp', 'Гиппокамп', GROUPS.beasts, 6, '2 (передние копыта)', 0, { ground: [1.5, 3], swim: [36, 72] }, {
        number: approximate(2, 20, 'табун'),
        treasure: 'Нет'
    });
    defineCreature('boar', 'Кабан', GROUPS.beasts, 3, '2 (клыки)', -1, { ground: [15, 30] }, {
        number: approximate(2, 20, 'группа'),
        features: ['невосприимчив к Ослаблению'],
        behavior: 'В группе до пяти взрослых самцов; в больших стадах 1 секач, 3 свиньи, 1 поросёнок на пять голов.'
    });
    defineCreature('goat-sheep', 'Коза или овца', GROUPS.beasts, [1, 2], '1 (бодание)', -1, { ground: [15, 30] }, {
        number: N('число не задано'),
        lair: 'В горах и на побережье стада иногда принадлежат циклопам.'
    });
    defineCreature('goat', 'Коза', GROUPS.beasts, [1, 2], '1 (бодание)', -1, { ground: [15, 30] }, { number: N(), parent: 'goat-sheep' });
    defineCreature('sheep', 'Овца', GROUPS.beasts, [1, 2], '1 (бодание)', -1, { ground: [15, 30] }, { number: N(), parent: 'goat-sheep' });
    defineCreature('lion', 'Лев', GROUPS.beasts, 4, '3 (укус и два когтя)', -1, { ground: [18, 36] }, {
        number: dice(2, 6),
        features: ['засада 1–3 (к6)'],
        behavior: 'Кормящихся можно обойти.'
    });
    defineCreature('horse', 'Лошадь', GROUPS.beasts, 6, '1 (копыта)', -1, { ground: [24, 48] }, {
        number: approximate(3, 30, 'табун')
    });
    defineCreature('bear', 'Медведь', GROUPS.beasts, 6, '2 (лапа и укус)', -1, { ground: [18, 36] }, {
        number: { kind: 'dice', count: 1, die: 6, mult: 1, note: '1–3 один, 4 два, 5 три, 6 четыре', faceMap: [1, 1, 1, 2, 3, 4] },
        features: ['медведица с медвежатами Мораль не проверяет']
    });
    defineCreature('mule', 'Мул', GROUPS.beasts, 5, '1 (копыта)', -1, { ground: [18, 36] }, {
        number: approximate(2, 20, 'одичавшие')
    });
    defineCreature('mule-packed', 'Мул с поклажей', GROUPS.beasts, 5, '1 (копыта)', -1, { ground: [18, 36] }, { number: N('по обстановке'), parent: 'mule' });
    defineCreature('monkey', 'Обезьяна', GROUPS.beasts, '6 (самец), 4 (самка)', '2 (хватка и укус)', -1, { ground: [12, 24], climb: [6, 12] }, {
        number: approximate(1, 10, 'группа'),
        features: ['30% самцов, 40% самок, 30% детёнышей', 'детёныши не участвуют в бою']
    });
    defineCreature('monkey-male', 'Обезьяна (самец)', GROUPS.beasts, 6, '2 (хватка и укус)', -1, { ground: [12, 24], climb: [6, 12] }, { number: N(), parent: 'monkey' });
    defineCreature('monkey-female', 'Обезьяна (самка)', GROUPS.beasts, 4, '2 (хватка и укус)', -1, { ground: [12, 24], climb: [6, 12] }, { number: N(), parent: 'monkey' });
    defineCreature('pegasus', 'Пегас', GROUPS.beasts, 9, '2 (копыта)', -1, { ground: [30, 60], fly: [48, 96] }, { number: fixed(1) });
    defineCreature('python', 'Питон', GROUPS.beasts, 5, '1 (укус или захват)', -1, { ground: [1.5, 3], swim: [3, 6] }, {
        number: dice(1, 3),
        behavior: 'Бросок 2к6: 2–4 уползает, 5–6 нападает при приближении, 7+ нападает сразу.'
    });
    defineCreature('tiger', 'Тигр', GROUPS.beasts, 5, '3 (укус и два когтя)', -1, { ground: [21, 42] }, {
        number: dice(1, 6),
        features: ['засада 1–3 (к6)']
    });
    defineCreature('aurochs', 'Тур', GROUPS.beasts, '12 (бык), 9 (корова)', '2 (рога и топтание)', -1, { ground: [24, 48] }, {
        number: complex('На 8+ (2к6) одиночный бык; иначе бык, к6 коров и 2к6 телят'),
        lair: null
    });
    defineCreature('aurochs-bull', 'Тур (бык)', GROUPS.beasts, 12, '2 (рога и топтание)', -1, { ground: [24, 48] }, { number: N(), parent: 'aurochs' });
    defineCreature('aurochs-cow', 'Тур (корова)', GROUPS.beasts, 9, '2 (рога и топтание)', -1, { ground: [24, 48] }, { number: N(), parent: 'aurochs' });

    // --- Люди ---
    defineCreature('human', 'Человек', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, {
        number: fixed(1),
        features: ['занятие, подготовка, снаряжение и намерения — решение Рефери'],
        behavior: 'Реакция только при неизвестных намерениях.'
    });
    defineCreature('human-soldiers', 'Солдаты', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, {
        number: complex('2к6: 2–5 к6; 6–10 к6×10; 11–12 к6×100 (II.2)'),
        features: ['предводители входят в численность'],
        status: 'pending-special'
    });
    defineCreature('human-bandits', 'Разбойники', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, {
        number: complex('Как у солдат; подготовка по прошлым занятиям (II.2)'),
        status: 'pending-special'
    });
    defineCreature('human-peasants', 'Мирные жители', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, {
        number: complex('2к6: 2–5 купцы, 6–7 обоз, 8–12 крестьяне (II.2)'),
        status: 'pending-special'
    });
    defineCreature('human-spellcaster', 'Заклинатель', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, {
        number: complex('Сопровождают к3 Воина (II.2)'),
        status: 'pending-special'
    });
    // Занятия из ячеек таблиц: это варианты статьи «Человек», а не старые
    // отряды 2.0. Численность каждого занятия решает Рефери.
    defineCreature('human-hunter', 'Охотник', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, { number: N('по обстановке'), parent: 'human', articleName: 'Человек' });
    defineCreature('human-woodcutter', 'Лесоруб', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, { number: N('по обстановке'), parent: 'human', articleName: 'Человек' });
    defineCreature('human-shepherd', 'Пастух', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, { number: N('по обстановке'), parent: 'human', articleName: 'Человек' });
    defineCreature('human-drover', 'Погонщик', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, { number: N('по обстановке'), parent: 'human', articleName: 'Человек' });
    defineCreature('human-guide', 'Проводник', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, { number: N('по обстановке'), parent: 'human', articleName: 'Человек' });
    defineCreature('human-caravan', 'Обоз', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, { number: complex('к6 повозок и к6×10 охраны (II.2)'), parent: 'human', articleName: 'Мирные жители', status: 'pending-special' });
    defineCreature('human-fishermen', 'Рыбаки', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, { number: N('по обстановке'), parent: 'human', articleName: 'Человек' });
    defineCreature('human-ferryman', 'Перевозчик', GROUPS.humans, 3, '1 (по оружию)', 0, { ground: [12, 24] }, { number: N('по обстановке'), parent: 'human', articleName: 'Человек' });

    // ---------- encounter table ----------

    var COLUMNS = [
        { id: 'forest', name: 'Лес' },
        { id: 'woodedHills', name: 'Лесистые холмы' },
        { id: 'thickets', name: 'Чащоба' },
        { id: 'jungle', name: 'Джунгли' },
        { id: 'hills', name: 'Холмы' },
        { id: 'mountains', name: 'Горы' },
        { id: 'open', name: 'Открытая местность' },
        { id: 'desert', name: 'Пустыня' },
        { id: 'coast', name: 'Побережье' },
        { id: 'rivers', name: 'Реки и озёра' },
        { id: 'swamp', name: 'Болото' }
    ];

    function opt(id, cond, label) {
        if (!REGISTRY[id]) throw new Error('Ячейка ссылается на неизвестную статью: ' + id);
        var option = { id: id, name: label || REGISTRY[id].name };
        if (cond) option.when = cond;
        return option;
    }
    function options() { return { kind: 'options', options: Array.prototype.slice.call(arguments) }; }
    function d6bands(bands) {
        return {
            kind: 'd6',
            bands: bands.map(function (b) {
                return { min: b[0], max: b[1], options: b[2].map(function (id) { return opt(id); }) };
            })
        };
    }
    function replaceBase(baseId, on, min, max, ids) {
        return {
            kind: 'options',
            options: [opt(baseId)],
            replacement: { on: on, min: min, max: max, options: ids.map(function (id) { return opt(id); }) }
        };
    }
    function waterCell(riverId, lakeId) {
        return { kind: 'water', river: [opt(riverId)], lake: [opt(lakeId)] };
    }

    var TABLES = {
        forest: {
            2: options(opt('unicorn-horse', null, 'Единорог'), opt('pegasus')),
            3: options(opt('hamadryad'), opt('dryad'), opt('norggen', { night: true })),
            4: options(opt('troll'), opt('minotaur')),
            5: d6bands([[1, 3, ['human-hunter', 'human-woodcutter']], [4, 5, ['human-bandits']], [6, 6, ['human-spellcaster']]]),
            6: options(opt('boar')),
            7: options(opt('wolf'), opt('aurochs')),
            8: options(opt('bear')),
            9: options(opt('fairy'), opt('elf'), opt('green-hound', { night: true })),
            10: options(opt('centaur'), opt('bugbear')),
            11: options(opt('ceryneian-hind'), opt('leshy')),
            12: options(opt('dragon-great'))
        },
        woodedHills: {
            2: options(opt('anakim')),
            3: options(opt('trau'), opt('troll')),
            4: options(opt('chimera'), opt('minotaur')),
            5: options(opt('griffin'), opt('hippogriff')),
            6: d6bands([[1, 3, ['human-soldiers']], [4, 5, ['human-bandits']], [6, 6, ['human-spellcaster']]]),
            7: options(opt('boar'), opt('goat-sheep')),
            8: options(opt('bear'), opt('wolf')),
            9: options(opt('ogre'), opt('bugbear')),
            10: options(opt('tengu'), opt('goblin'), opt('rotting-hound', { night: true })),
            11: options(opt('dragon')),
            12: options(opt('dragon-great'))
        },
        thickets: {
            2: options(opt('dragon-great')),
            3: options(opt('hamadryad'), opt('leshy')),
            4: options(opt('dryad'), opt('ceryneian-hind')),
            5: options(opt('satyr'), opt('centaur')),
            6: options(opt('bugbear'), opt('elf')),
            7: options(opt('boar'), opt('aurochs')),
            8: options(opt('bear'), opt('wolf')),
            9: options(opt('tengu'), opt('fairy')),
            10: options(opt('troll'), opt('minotaur'), opt('giant-spider', { night: true })),
            11: replaceBase('lycanthrope-bear', 'trail', 4, 6, ['human-bandits']),
            12: options(opt('hydra'))
        },
        jungle: {
            2: options(opt('hydra')),
            3: options(opt('djinn'), opt('ifrit')),
            4: options(opt('naga')),
            5: options(opt('tiger'), opt('lycanthrope-lion')),
            6: options(opt('python'), opt('viper', { water: 'any' })),
            7: options(opt('monkey')),
            8: d6bands([[1, 3, ['boar']], [4, 5, ['human-hunter']], [6, 6, ['human-bandits']]]),
            9: options(opt('tigbanua'), opt('bugbear')),
            10: options(opt('rakshasa')),
            11: options(opt('tengu')),
            12: options(opt('dragon-great'))
        },
        hills: {
            2: options(opt('anakim')),
            3: options(opt('nemean-lion')),
            4: options(opt('chimera'), opt('roc')),
            5: options(opt('ogre'), opt('bugbear')),
            6: options(opt('hippogriff')),
            7: options(opt('horse'), opt('sheep')),
            8: d6bands([[1, 3, ['wolf']], [4, 5, ['human-shepherd']], [6, 6, ['human-bandits']]]),
            9: options(opt('boar'), opt('aurochs')),
            10: options(opt('griffin')),
            11: options(opt('dragon')),
            12: options(opt('dragon-great'))
        },
        mountains: {
            2: options(opt('dragon-great')),
            3: options(opt('trau')),
            4: options(opt('roc'), opt('chimera')),
            5: options(opt('troll'), opt('minotaur')),
            6: options(opt('griffin'), opt('hippogriff')),
            7: d6bands([[1, 3, ['dwarf']], [4, 5, ['human-drover']], [6, 6, ['human-soldiers']]]),
            8: options(opt('goat'), opt('bear')),
            9: options(opt('ogre'), opt('nymph-oread')),
            10: options(opt('cyclops'), opt('sphinx')),
            11: options(opt('dragon')),
            12: options(opt('anakim'))
        },
        open: {
            2: options(opt('pegasus'), opt('unicorn-horse', null, 'Единорог')),
            3: options(opt('dragon')),
            4: options(opt('nemean-lion'), opt('chimera')),
            5: options(opt('lion'), opt('wolf')),
            6: options(opt('boar'), opt('aurochs')),
            7: d6bands([[1, 3, ['human-peasants']], [4, 4, ['human-soldiers']], [5, 5, ['human-bandits']], [6, 6, ['human-spellcaster']]]),
            8: options(opt('aurochs'), opt('sheep')),
            9: options(opt('horse')),
            10: options(opt('griffin'), opt('elf')),
            11: options(opt('hippogriff'), opt('roc')),
            12: options(opt('dragon-great'))
        },
        desert: {
            2: options(opt('unicorn-oryx')),
            3: options(opt('ifrit')),
            4: options(opt('basilisk')),
            5: options(opt('sphinx')),
            6: d6bands([[1, 3, ['human-guide']], [4, 5, ['human-caravan']], [6, 6, ['human-bandits']]]),
            7: options(opt('viper'), opt('wolf')),
            8: options(opt('mule-packed')),
            9: options(opt('djinn', { oasis: true }), opt('ifrit')),
            10: options(opt('roc'), opt('sphinx-beast')),
            11: options(opt('ghoul')),
            12: options(opt('hydra'))
        },
        coast: {
            2: options(opt('sea-serpent', null, 'Морской змей'), opt('aspidochelone')),
            3: options(opt('trau')),
            4: options(opt('cyclops')),
            5: options(opt('nymph-nereid'), opt('undine', null, 'Ундина')),
            6: options(opt('hippocamp'), opt('sea-serpent-small')),
            7: d6bands([[1, 3, ['human-fishermen']], [4, 5, ['human-ferryman']], [6, 6, ['human-bandits']]]),
            8: options(opt('griffin')),
            9: options(opt('wolf'), opt('sheep')),
            10: options(opt('roc')),
            11: options(opt('dragon')),
            12: options(opt('sea-serpent-giant'))
        },
        rivers: {
            2: options(opt('hydra', { lair: true }), opt('dragon')),
            3: waterCell('nymph-naiad', 'stymphalian-bird'),
            4: options(opt('naga'), opt('fairy'), opt('asrai', { night: true })),
            5: options(opt('bear'), opt('aurochs'), opt('afanc', { day: true })),
            6: options(opt('boar'), opt('wolf')),
            7: d6bands([[1, 3, ['human-fishermen']], [4, 5, ['human-ferryman']], [6, 6, ['human-bandits']]]),
            8: options(opt('viper')),
            9: options(opt('goat-sheep'), opt('goblin', { night: true })),
            10: options(opt('python'), opt('al'), opt('beithir')),
            11: options(opt('sea-serpent-small', { water: 'lake-big' }), opt('lycanthrope-bear')),
            12: options(opt('dragon-great'))
        },
        swamp: {
            2: options(opt('hydra', { lair: true }), opt('dragon')),
            3: options(opt('djinn'), opt('ifrit')),
            4: options(opt('al'), opt('naga')),
            5: options(opt('stymphalian-bird')),
            6: options(opt('goblin')),
            7: options(opt('viper'), opt('boar')),
            8: options(opt('python'), opt('fairy', { night: true })),
            9: replaceBase('will-o-wisp', 'causeway', 4, 6, ['human-bandits']),
            10: options(opt('naga'), opt('bugbear')),
            11: options(opt('lycanthrope-wolf')),
            12: options(opt('dragon-great'))
        }
    };

    // ---------- context ----------

    function normalizeContext(ctx) {
        ctx = ctx || {};
        var out = {};
        if (ctx.time === 'night' || ctx.time === 'day' || ctx.time === 'evening') out.time = ctx.time;
        if (ctx.water === 'river' || ctx.water === 'lake' || ctx.water === 'lake-big' || ctx.water === 'none') out.water = ctx.water;
        if (typeof ctx.oasis === 'boolean') out.oasis = ctx.oasis;
        if (typeof ctx.lair === 'boolean') out.lair = ctx.lair;
        if (typeof ctx.trail === 'boolean') out.trail = ctx.trail;
        if (typeof ctx.causeway === 'boolean') out.causeway = ctx.causeway;
        if (typeof ctx.shore === 'boolean') out.shore = ctx.shore;
        if (typeof ctx.settlement === 'boolean') out.settlement = ctx.settlement;
        if (typeof ctx.ford === 'boolean') out.ford = ctx.ford;
        if (ctx.graveyard || ctx.massDeath) out.graveyard = true;
        return out;
    }

    function waterMatches(required, actual) {
        if (required === 'any') return actual === 'river' || actual === 'lake' || actual === 'lake-big';
        if (required === 'lake') return actual === 'lake' || actual === 'lake-big';
        return required === actual;
    }

    function conditionState(cond, ctx) {
        // 'ok' | 'no' | 'unknown'; unknown означает, что Рефери должен уточнить.
        var unknown = [];
        if (!cond) return { state: 'ok', missing: [] };
        if (cond.day) {
            if (ctx.time === undefined) unknown.push('time');
            else if (ctx.time !== 'day') return {state:'no',missing:[]};
        }
        if (cond.night) {
            if (ctx.time === undefined) unknown.push('time');
            else if (ctx.time !== 'night') return { state: 'no', missing: [] };
        }
        if (cond.water) {
            if (ctx.water === undefined) unknown.push('water');
            else if (!waterMatches(cond.water, ctx.water)) return { state: 'no', missing: [] };
        }
        if (cond.oasis && !ctx.settlement) {
            if (ctx.oasis === undefined) unknown.push('oasis');
            else if (!ctx.oasis) return { state: 'no', missing: [] };
        }
        if (cond.lair) {
            if (ctx.lair === undefined) unknown.push('lair');
            else if (!ctx.lair) return { state: 'no', missing: [] };
        }
        if (cond.trail) {
            if (ctx.trail === undefined) unknown.push('trail');
            else if (!ctx.trail) return { state: 'no', missing: [] };
        }
        if (cond.ford) {
            if (ctx.ford === undefined) unknown.push('ford');
            else if (!ctx.ford) return { state: 'no', missing: [] };
        }
        return { state: unknown.length ? 'unknown' : 'ok', missing: unknown };
    }

    function filterOptions(list, ctx) {
        var valid = [];
        var excluded = [];
        var needs = [];
        list.forEach(function (option) {
            var check = conditionState(option.when, ctx);
            var required = REGISTRY[option.id] && REGISTRY[option.id].requiresLair;
            if (required) {
                if (ctx.lair === undefined) {
                    check.state = 'unknown';
                    if (check.missing.indexOf('lair') < 0) check.missing.push('lair');
                } else if (!ctx.lair) {
                    check.state = 'no';
                    check.missing = [];
                }
            }
            if (check.state === 'ok') valid.push(option);
            else if (check.state === 'no') excluded.push({ id: option.id, reason: 'несовместимое обстоятельство' });
            else {
                excluded.push({ id: option.id, reason: 'контекст не уточнён: ' + check.missing.join(', ') });
                check.missing.forEach(function (m) { if (needs.indexOf(m) < 0) needs.push(m); });
            }
        });
        return { valid: valid, excluded: excluded, needs: needs };
    }

    function findBand(cell, face) {
        for (var i = 0; i < cell.bands.length; i++) {
            if (face >= cell.bands[i].min && face <= cell.bands[i].max) return cell.bands[i];
        }
        return null;
    }

    // resume сохраняет уже выпавшие внутренние кости ячейки (к6 полосы и к6
    // замены). Повторный вызов после needs-context не перебрасывает их.
    function resolveCell(column, sum, context, rng, known, resume) {
        if (!TABLES[column]) throw new Error('Неизвестный столбец: ' + column);
        if (sum < 2 || sum > 12) throw new Error('Сумма 2к6 вне диапазона: ' + sum);
        resume = resume || null;
        var cell = TABLES[column][sum];
        var ctx = normalizeContext(context);
        var result = {
            status: 'resolved',
            version: VERSION,
            column: column,
            sum: sum,
            cellKind: cell.kind,
            candidates: [],
            excluded: [],
            needs: [],
            selected: null,
            replacement: null,
            rolls: []
        };

        if (known) {
            if (!REGISTRY[known.id]) throw new Error('Неизвестная известная встреча: ' + known.id);
            result.status = 'known';
            result.selected = known.id;
            result.candidates = [known.id];
            return result;
        }

        if (cell.kind === 'water') {
            var lakeCheck = conditionState({ water: 'lake' }, ctx);
            if (ctx.water === undefined) {
                result.status = 'needs-context';
                result.needs = ['water'];
                result.excluded = [
                    { id: cell.river[0].id, reason: 'контекст не уточнён: water' },
                    { id: cell.lake[0].id, reason: 'контекст не уточнён: water' }
                ];
                return result;
            }
            var waterOptions = ctx.water === 'river' ? cell.river : (lakeCheck.state === 'ok' ? cell.lake : null);
            if (!waterOptions) {
                result.status = 'no-valid';
                return result;
            }
            result.candidates = waterOptions.map(function (o) { return o.id; });
            result.selected = waterOptions[0].id;
            return result;
        }

        var options;
        if (cell.kind === 'd6') {
            var face;
            if (resume && resume.cellRoll !== undefined && resume.cellRoll !== null) {
                assertFace(resume.cellRoll, 6);
                face = resume.cellRoll;
            } else {
                face = rng.d6('к6 по ячейке ' + column + ' ' + sum);
            }
            result.rolls.push({ kind: 'd6', face: face, purpose: 'ячейка' });
            var band = findBand(cell, face);
            if (!band) throw new Error('Нет полосы к6 для грани ' + face);
            options = band.options;
        } else {
            options = cell.options;
        }

        var filtered = filterOptions(options, ctx);
        result.excluded = filtered.excluded;
        result.needs = filtered.needs;

        if (filtered.valid.length === 0) {
            if (filtered.needs.length) {
                result.status = 'needs-context';
            } else {
                result.status = 'no-valid';
            }
            return result;
        }
        if (filtered.needs.length) {
            // Есть допустимые варианты, но судьба исключённых зависит от контекста.
            result.status = 'needs-context';
            result.candidates = filtered.valid.map(function (o) { return o.id; });
            return result;
        }

        if (cell.replacement) {
            var onKey = cell.replacement.on;
            var onUnknown = ctx[onKey] === undefined;
            if (onUnknown) {
                result.status = 'needs-context';
                result.needs = [onKey];
                result.candidates = filtered.valid.map(function (o) { return o.id; });
                return result;
            }
            if (ctx[onKey]) {
                var replayFace;
                if (resume && resume.replacementRoll !== undefined && resume.replacementRoll !== null) {
                    assertFace(resume.replacementRoll, 6);
                    replayFace = resume.replacementRoll;
                } else {
                    replayFace = rng.d6('к6 замены');
                }
                result.rolls.push({ kind: 'd6', face: replayFace, purpose: 'замена' });
                if (replayFace >= cell.replacement.min && replayFace <= cell.replacement.max) {
                    var replFiltered = filterOptions(cell.replacement.options, ctx);
                    result.candidates = replFiltered.valid.map(function (o) { return o.id; });
                    result.excluded = replFiltered.excluded;
                    result.needs = replFiltered.needs;
                    result.replacement = { on: onKey, face: replayFace };
                    if (replFiltered.valid.length === 0) {
                        result.status = replFiltered.needs.length ? 'needs-context' : 'no-valid';
                        return result;
                    }
                    if (replFiltered.needs.length) {
                        result.status = 'needs-context';
                        return result;
                    }
                    result.selected = chooseUniform(replFiltered.valid, rng, 'выбор замены').id;
                    return result;
                }
            }
        }

        result.candidates = filtered.valid.map(function (o) { return o.id; });
        if (filtered.valid.length === 1) {
            result.selected = filtered.valid[0].id;
            return result;
        }
        var chosen = chooseUniform(filtered.valid, rng, 'выбор варианта встречи');
        result.selected = chosen.id;
        return result;
    }

    function rollEncounter(column, context, rng, known, resume) {
        if ((context && context.known) || known) {
            var knownId = known || context.known.id;
            if (!REGISTRY[knownId]) throw new Error('Неизвестная известная встреча: ' + knownId);
            return {
                status: 'known',
                version: VERSION,
                column: column || null,
                sum: null,
                cellKind: null,
                candidates: [knownId],
                excluded: [],
                needs: [],
                selected: knownId,
                replacement: null,
                rolls: []
            };
        }
        var first;
        var second;
        if (resume && resume.dice) {
            first = resume.dice[0];
            second = resume.dice[1];
            assertFace(first, 6);
            assertFace(second, 6);
        } else {
            first = rng.d6('2к6 таблицы');
            second = rng.d6('2к6 таблицы');
        }
        var sum = first + second;
        var result = resolveCell(column, sum, context, rng, null, resume);
        result.dice = [first, second];
        return result;
    }

    // >>> II.2 HUMAN PROCEDURES >>>
    // ---------- 85 human formulas (Appendix II) ----------
    // id, exact name, group, modes [cost, preparation rounds, save].
    var FORMULA_DATA = [
        ["common-create-fruit", "Создание плодов", "common", [[1, 1, "6+"]]],
        ["common-create-water", "Создание воды", "common", [[1, 1, "6+"]]],
        ["common-gambling", "Азартная игра", "common", [[1, 1, "6+"]]],
        ["common-open-door", "Открытие двери", "common", [[1, 1, "6+"]]],
        ["common-mage-sight", "Зрение Мага", "common", [[1, 1, "6+"]]],
        ["common-create-music", "Создание музыки", "common", [[2, 1, "6+"]]],
        ["common-vigor", "Бодрость", "common", [[2, 1, "6+"], [4, 2, "7+"], [6, 5, "8+"]]],
        ["common-find-silver", "Поиск серебра", "common", [[2, 1, "6+"]]],
        ["common-levitation", "Левитация", "common", [[2, 1, "6+"]]],
        ["common-understanding", "Взаимопонимание", "common", [[2, 1, "6+"]]],
        ["common-farming", "Земледелие", "common", [[3, 1, "7+"]]],
        ["common-charm-snake", "Очарование змеи", "common", [[3, 1, "7+"]]],
        ["common-dispel", "Снятие чар", "common", [[3, 1, "7+"]]],
        ["common-darkvision", "Зрение в темноте", "common", [[3, 1, "7+"]]],
        ["common-find-gems", "Поиск Самоцветов", "common", [[3, 1, "7+"]]],
        ["common-unlock", "Отпирание темницы и замка", "common", [[3, 1, "7+"]]],
        ["common-telepathy", "Телепатия / мысленные удары", "common", [[3, 1, "7+"], [9, 10, "9+"]]],
        ["common-hide-treasure", "Сокрытие сокровища", "common", [[4, 2, "7+"]]],
        ["common-flight", "Полёт", "common", [[4, 2, "7+"]]],
        ["common-suggestion", "Внушение", "common", [[4, 2, "7+"]]],
        ["common-charm-person", "Очарование человека", "common", [[5, 2, "7+"]]],
        ["common-bewitch", "Заворожение", "common", [[5, 2, "7+"]]],
        ["common-deceptive-form", "Обманчивый облик", "common", [[5, 2, "7+"]]],
        ["common-wish", "Желание", "common", [[6, 5, "8+"]]],
        ["common-poison", "Яд", "common", [[6, 5, "8+"]]],
        ["common-blizzard", "Метель", "common", [[7, 5, "8+"]]],
        ["common-mind-control", "Подчинение разума", "common", [[8, 10, "8+"]]],
        ["common-pursuit", "Преследование", "common", [[8, 10, "8+"]]],
        ["common-longevity", "Долголетие", "common", [[10, 10, "9+"]]],
        ["special-carefree", "Беззаботность", "special", [[2, 1, "6+"]]],
        ["special-charisma", "Харизма", "special", [[2, 1, "6+"]]],
        ["special-dwarf-ward", "Защита дварфов", "special", [[2, 1, "6+"]]],
        ["special-eloquence", "Красноречие", "special", [[2, 1, "6+"]]],
        ["special-inspiration", "Вдохновение", "special", [[3, 1, "7+"]]],
        ["special-harvest-curse", "Проклятие урожая", "special", [[4, 2, "7+"]]],
        ["special-strength", "Сила", "special", [[4, 2, "7+"]]],
        ["special-horse-control", "Управление лошадьми", "special", [[5, 2, "7+"]]],
        ["special-rain", "Дождь", "special", [[5, 2, "7+"]]],
        ["special-theft", "Кража", "special", [[5, 2, "7+"]]],
        ["special-dispel-magic", "Рассеивание магии", "special", [[6, 5, "8+"]]],
        ["special-ecstasy", "Экстаз", "special", [[6, 5, "8+"]]],
        ["special-wind", "Ветер", "special", [[6, 5, "8+"]]],
        ["special-luck", "Удача", "special", [[7, 5, "8+"]]],
        ["special-charm-all", "Очарование всех", "special", [[8, 10, "8+"]]],
        ["special-fear", "Страх", "special", [[8, 10, "8+"]]],
        ["special-shapeshift", "Смена облика", "special", [[8, 10, "8+"]]],
        ["special-curse", "Проклятие или Запрет", "special", [[8, 10, "8+"]]],
        ["special-future-knowledge", "Знание будущего", "special", [[8, 10, "8+"]]],
        ["special-empathy", "Эмпатия", "special", [[9, 10, "9+"]]],
        ["special-trance", "Транс", "special", [[9, 10, "9+"]]],
        ["special-vitality", "Жизненная сила", "special", [[10, 10, "9+"]]],
        ["special-teleport", "Телепортация", "special", [[10, 10, "9+"]]],
        ["special-whirlwind", "Вихрь", "special", [[10, 10, "9+"]]],
        ["light-radiance", "Свет", "light", [[2, 1, "6+"]]],
        ["light-ward-dark", "Защита от Тьмы", "light", [[2, 1, "6+"]]],
        ["light-healing", "Исцеление", "light", [[3, 1, "7+"]]],
        ["light-obedience", "Повиновение", "light", [[4, 2, "7+"]]],
        ["light-warrior-ward", "Защита воинов", "light", [[4, 2, "7+"]]],
        ["light-consecration", "Освящение", "light", [[4, 2, "7+"]]],
        ["light-truth", "Правда", "light", [[5, 2, "7+"]]],
        ["light-invisibility", "Невидимость", "light", [[6, 5, "8+"]]],
        ["light-loyalty", "Верность", "light", [[6, 5, "8+"]]],
        ["light-fire", "Огонь", "light", [[7, 5, "8+"]]],
        ["light-dragon-ward", "Защита от драконов", "light", [[7, 5, "8+"]]],
        ["light-lightning", "Молния", "light", [[7, 5, "8+"]]],
        ["light-exorcism", "Экзорцизм", "light", [[7, 5, "8+"]]],
        ["light-confusion", "Смятение", "light", [[8, 10, "8+"]]],
        ["light-might", "Мощь", "light", [[8, 10, "8+"]]],
        ["light-cure-stupidity", "Исцеление глупости", "light", [[9, 10, "9+"]]],
        ["light-destruction", "Уничтожение", "light", [[10, 10, "9+"]]],
        ["light-searing-light", "Жгучий свет", "light", [[10, 10, "9+"]]],
        ["light-iron-mist", "Железный туман", "light", [[10, 10, "9+"]]],
        ["dark-audacity", "Дерзость", "dark", [[3, 1, "7+"]]],
        ["dark-cunning", "Коварство", "dark", [[3, 1, "7+"]]],
        ["dark-hatred", "Ненависть", "dark", [[3, 1, "7+"]]],
        ["dark-malice", "Злоба", "dark", [[3, 1, "7+"]]],
        ["dark-control-dead", "Управление мёртвыми", "dark", [[3, 1, null]]],
        ["dark-gloom", "Тьма", "dark", [[4, 2, "7+"]]],
        ["dark-bleeding-wounds", "Кровоточащие раны", "dark", [[6, 5, "8+"]]],
        ["dark-frenzy", "Безумная ярость", "dark", [[6, 5, "8+"]]],
        ["dark-animate-dead", "Оживление мёртвых", "dark", [[6, 5, null]]],
        ["dark-agony", "Агония", "dark", [[7, 5, "8+"]]],
        ["dark-fire", "Огонь Тьмы", "dark", [[8, 10, "8+"]]],
        ["dark-plague", "Мор", "dark", [[8, 10, "8+"]]],
        ["dark-dread", "Ужас", "dark", [[8, 10, "8+"]]],
        ["dark-wrath", "Гнев и месть", "dark", [[9, 10, "9+"]]],
        ["dark-corruption", "Порча", "dark", [[9, 10, "9+"]]],
        ["dark-destruction", "Разрушение", "dark", [[9, 10, "9+"]]],
        ["dark-madness", "Безумие", "dark", [[10, 10, "9+"]]],
        ["dark-knowledge", "Знание", "dark", [[10, 10, "9+"]]],
        ["dark-necromancy", "Некромантия", "dark", [[10, 10, "9+"]]]
    ];

    var FORMULA_GROUP_NAMES = { common: 'Общие', special: 'Особые', light: 'Света', dark: 'Тьмы' };
    var FORMULAS = FORMULA_DATA.map(function (row) {
        return {
            id: row[0],
            name: row[1],
            group: row[2],
            source: 'Приложение II. Чары ' + FORMULA_GROUP_NAMES[row[2]],
            modes: row[3].map(function (m) { return { cost: m[0], prep: m[1], save: m[2] }; })
        };
    });
    var FORMULA_BY_ID = {};
    FORMULAS.forEach(function (f) {
        if (FORMULA_BY_ID[f.id]) throw new Error('Повторная формула: ' + f.id);
        FORMULA_BY_ID[f.id] = f;
    });

    function spellMultiplier(group, path, tradition) {
        if (group === 'common') return 1;
        if (path !== 'light' && path !== 'independent' && path !== 'dark') return null;
        if (group === 'special') return path === 'independent' ? 1 : 2;
        if (group === 'light') {
            if (path === 'light') return 1;
            if (path === 'independent' && tradition === 'light') return 2;
            return null;
        }
        if (group === 'dark') {
            if (path === 'dark') return 1;
            if (path === 'independent' && tradition === 'dark') return 2;
            return null;
        }
        return null;
    }

    function formulaModes(entry, path, tradition, pn) {
        var mult = spellMultiplier(entry.group, path, tradition);
        return entry.modes.map(function (m) {
            var effective = mult === null ? null : m.cost * mult;
            var available = mult !== null && (pn === undefined || effective <= pn);
            return {
                cost: m.cost,
                prep: m.prep,
                save: m.save,
                multiplier: mult,
                effectiveCost: effective,
                available: available
            };
        });
    }

    function formulaCanLearn(entry, path, tradition, pn) {
        return formulaModes(entry, path, tradition, pn).some(function (m) { return m.available; });
    }

    function formulasFilter(opts) {
        opts = opts || {};
        return FORMULAS.filter(function (entry) {
            if (opts.group && entry.group !== opts.group) return false;
            return formulaCanLearn(entry, opts.path || 'undefined', opts.tradition || null, opts.pn);
        });
    }

    function initialCommonCandidates() {
        return FORMULAS.filter(function (entry) {
            return entry.group === 'common' && entry.modes.some(function (m) { return m.cost <= 3; });
        });
    }

    function validateInitialCommon(ids, pn, path, tradition) {
        var issues = [];
        ids = ids || [];
        if (ids.length !== 3) issues.push({ code: 'count', message: 'Нужно ровно три начальные Общие формулы' });
        var seen = {};
        ids.forEach(function (id) {
            if (seen[id]) issues.push({ code: 'duplicate', id: id, message: 'Формула выбрана дважды' });
            seen[id] = true;
            var entry = FORMULA_BY_ID[id];
            if (!entry) {
                issues.push({ code: 'unknown', id: id, message: 'Неизвестная формула' });
                return;
            }
            if (entry.group !== 'common') {
                issues.push({ code: 'not-common', id: id, message: 'Начальная формула должна быть Общей' });
                return;
            }
            if (!entry.modes.some(function (m) { return m.cost <= 3; })) {
                issues.push({ code: 'cost-over-3', id: id, message: 'Нет доступного режима стоимостью не выше 3' });
            }
            if (!formulaCanLearn(entry, path || 'undefined', tradition || null, pn)) {
                issues.push({ code: 'pn', id: id, message: 'Ни один режим не укладывается в Предел Напряжения' });
            }
        });
        return { valid: issues.length === 0, issues: issues };
    }

    // ---------- human procedures (II.2) ----------

    var HUMAN_TABLES = {
        composition: {
            open: { name: 'Открытая', cavalry: [[7, 12]], infantry: [[2, 5]], mixed: [[6, 6]], share: [5, 20] },
            city: { name: 'Город', cavalry: [[12, 12]], infantry: [[2, 3]], mixed: [[4, 11]], share: [45, 95] },
            mountains: { name: 'Горы', cavalry: [[11, 12]], infantry: [[2, 3]], mixed: [[4, 10]], share: [45, 75] },
            forest: { name: 'Лес', cavalry: [[10, 12]], infantry: [[2, 3]], mixed: [[4, 9]], share: [10, 90] },
            swamp: { name: 'Болото', cavalry: [[12, 12]], infantry: [[2, 2]], mixed: [[3, 11]], share: [65, 95] },
            desert: { name: 'Пустыня', cavalry: [[4, 12]], infantry: [[2, 2]], mixed: [[3, 3]], share: [5, 10] },
            other: { name: 'Прочая', cavalry: [[10, 12]], infantry: [[2, 4]], mixed: [[5, 9]], share: [10, 60] }
        },
        weapons: {
            cavalry: [[2, 4, 'bow'], [5, 5, 'sword'], [6, 6, 'sword'], [7, 8, 'sword'], [9, 10, 'spear'], [11, 12, 'spear']],
            cavalryPlain: [[2, 4, 'spear'], [5, 5, 'sword'], [6, 6, 'sword'], [7, 8, 'bow'], [9, 10, 'bow'], [11, 12, 'bow']],
            infantry: [[2, 4, 'missile'], [5, 5, 'missile'], [6, 6, 'sword'], [7, 8, 'sword'], [9, 10, 'spear'], [11, 12, 'longSpear']]
        },
        missile: [[1, 2, 'shortBow'], [3, 5, 'crossbow'], [6, 6, 'longBow']],
        armor: {
            horseArchers: [[2, 12, 'light']],
            cavalrySwords: [[2, 7, 'light'], [8, 9, 'medium'], [10, 12, 'superheavy']],
            cavalrySpears: [[2, 2, 'light'], [3, 5, 'medium'], [6, 12, 'superheavy']],
            footShooters: [[2, 12, 'light']],
            footSwords: [[2, 6, 'light'], [7, 9, 'medium'], [10, 12, 'superheavy']],
            footSpears: [[2, 6, 'light'], [7, 10, 'medium'], [11, 12, 'superheavy']],
            footLongSpears: [[2, 5, 'light'], [6, 9, 'medium'], [10, 12, 'superheavy']]
        },
        shields: {
            light: { infantry: 8, cavalry: 10 },
            medium: { infantry: 7, cavalry: 8 },
            superheavy: { infantry: 'always', cavalry: 6 }
        },
        civilians: [[2, 5, 'merchants'], [6, 7, 'caravan'], [8, 12, 'peasants']],
        humanStatus: [
            { id: 'poor', name: 'Бедное', range: [2, 5], monthlySilver: 6, magicThreshold: 12 },
            { id: 'common', name: 'Простонародное', range: [6, 8], monthlySilver: 18, magicThreshold: 12 },
            { id: 'wellOff', name: 'Состоятельное', range: [9, 11], monthlySilver: 60, magicThreshold: 11 },
            { id: 'noble', name: 'Знатное', range: [12, 12], monthlySilver: 300, magicThreshold: 10 }
        ]
    };

    var WEAPON_NAMES = {
        bow: 'Лук', sword: 'Меч', spear: 'Копьё', missile: 'Метательное оружие',
        shortBow: 'Короткий лук', crossbow: 'Арбалет', longBow: 'Длинный лук', longSpear: 'Длинное копьё'
    };
    var ARMOR_NAMES = { light: 'Лёгкий', medium: 'Средний', superheavy: 'Сверхтяжёлый' };

    function isWholeNumber(n) {
        return typeof n === 'number' && isFinite(n) && Math.floor(n) === n;
    }

    // Единый валидатор численности (II.4B «Частные модели» и реестр населения логова).
    function wholeCount(value, label) {
        if (!isWholeNumber(value) || value < 0) throw new Error((label || 'Численность') + ' должна быть неотрицательным целым: ' + value);
        return value;
    }

    function bandOf(bands, value) {
        for (var i = 0; i < bands.length; i++) {
            if (value >= bands[i][0] && value <= bands[i][1]) return bands[i][2];
        }
        return null;
    }

    function inRanges(ranges, value) {
        return ranges.some(function (r) { return value >= r[0] && value <= r[1]; });
    }

    var TERRAIN_ALIASES = {
        forest: 'forest', woodedHills: 'forest', thickets: 'forest',
        hills: 'other', jungle: 'other', mountains: 'mountains',
        open: 'open', desert: 'desert', coast: 'other', rivers: 'other', swamp: 'swamp'
    };

    function terrainForColumn(column) {
        return TERRAIN_ALIASES[column] || 'other';
    }

    function rollSoldierTotal(rng) {
        var a = rng.d6('2к6 численности отряда');
        var b = rng.d6('2к6 численности отряда');
        var sum = a + b;
        var countDie = rng.d6('к6 численности отряда');
        var mult = sum <= 5 ? 1 : (sum <= 10 ? 10 : 100);
        return {
            total: countDie * mult,
            sum: sum,
            dice: [a, b],
            countDie: countDie,
            multiplier: mult,
            source: 'Солдаты. Численность',
            label: sum + ' → к6' + (mult > 1 ? '×' + mult : '')
        };
    }

    function rollComposition(terrain, total, rng) {
        var row = HUMAN_TABLES.composition[terrain];
        if (!row) throw new Error('Неизвестная местность состава: ' + terrain);
        if (!isWholeNumber(total) || total < 1) throw new Error('Численность должна быть целым положительным числом');
        for (let attempt=0; attempt<1000; attempt++) {
        var a = rng.d6('2к6 состава отряда');
        var b = rng.d6('2к6 состава отряда');
        var sum = a + b;
        var base = {
            type: 'military',
            terrain: terrain,
            rowName: row.name,
            total: total,
            compositionSum: sum,
            compositionDice: [a, b],
            source: 'Солдаты. Состав отряда',
            leadersIncluded: true
        };
        if (inRanges(row.cavalry, sum)) {
            return Object.assign(base, { status: 'resolved', kind: 'cavalry', cavalry: total, infantry: 0 });
        }
        if (inRanges(row.infantry, sum)) {
            return Object.assign(base, { status: 'resolved', kind: 'infantry', cavalry: 0, infantry: total });
        }
        if (inRanges(row.mixed, sum)) {
            var minInf = Math.max(1, Math.ceil(total * row.share[0] / 100));
            var maxInf = Math.min(total - 1, Math.floor(total * row.share[1] / 100));
            var mixed = Object.assign(base, {
                status: 'needs-composition-choice',
                kind: 'mixed',
                allowedPercent: [row.share[0], row.share[1]],
                allowedInfantry: [minInf, maxInf],
                note: 'Выберите целое число пехоты в допустимом промежутке; доли не разыгрываются случайно.'
            });
            if (minInf > maxInf) continue;
            return mixed;
        }
        throw new Error('Сумма 2к6 вне таблицы состава: ' + sum);
        }
        throw Error('Не удалось получить допустимый состав. Проверьте источник костей.');
    }

    function setComposition(group, infantryCount) {
        if (!group || group.kind !== 'mixed' || !group.allowedInfantry) {
            throw new Error('Состав не является смешанным');
        }
        if (!isWholeNumber(infantryCount) || infantryCount < group.allowedInfantry[0] || infantryCount > group.allowedInfantry[1]) {
            return Object.assign({}, group, {
                status: 'invalid-choice',
                issue: 'Пехота должна быть целым числом от ' + group.allowedInfantry[0] + ' до ' + group.allowedInfantry[1]
            });
        }
        var out = Object.assign({}, group, {
            status: 'resolved',
            kind: 'mixed',
            cavalry: group.total - infantryCount,
            infantry: infantryCount,
            choice: {
                infantry: infantryCount,
                cavalry: group.total - infantryCount,
                allowedInfantry: group.allowedInfantry.slice(),
                source: 'решение Рефери'
            }
        });
        if (group.weapons || group.armor || group.shields) {
            out.equipmentStale = true;
            out.weapons = null;
            out.armor = null;
            out.shields = null;
            out.transport = null;
            out.stage = 'composition-changed';
            out.rolls = (group.rolls || []).filter(function (r) {
                return r.kind === 'soldier-total' || r.kind === 'composition';
            });
        }
        return out;
    }

    function weaponFor(kind, terrain, sum) {
        var bands;
        if (kind === 'cavalry') {
            bands = (terrain === 'open' || terrain === 'desert') ? HUMAN_TABLES.weapons.cavalryPlain : HUMAN_TABLES.weapons.cavalry;
        } else if (kind === 'infantry') {
            bands = HUMAN_TABLES.weapons.infantry;
        } else {
            throw new Error('Неизвестный род войск: ' + kind);
        }
        var weapon = bandOf(bands, sum);
        if (!weapon) throw new Error('Сумма оружия вне таблицы: ' + sum);
        return weapon;
    }

    function restrictedTerrain(terrain, context) {
        return terrain === 'desert' || terrain === 'swamp' || Boolean(context && context.water);
    }

    function applyWeaponRestrictions(weapon, kind, terrain, context) {
        if (!restrictedTerrain(terrain, context)) return { weapon: weapon, changed: false, reason: null };
        if (kind === 'cavalry' && weapon === 'spear') {
            return { weapon: 'sword', changed: true, reason: 'В пустыне, на болоте и на воде конница вместо копий вооружается мечами' };
        }
        if (kind === 'infantry' && weapon === 'longSpear') {
            return { weapon: 'spear', changed: true, reason: 'В пустыне, на болоте и на воде длинные копья заменяются обычными' };
        }
        if (kind === 'infantry' && weapon === 'longBow') {
            return { weapon: 'shortBow', changed: true, reason: 'В пустыне, на болоте и на воде длинные луки заменяются короткими' };
        }
        return { weapon: weapon, changed: false, reason: null };
    }

    function rollWeapons(group, terrain, context, rng) {
        if (group.status !== 'resolved') throw new Error('Сначала согласуйте состав отряда');
        var out = { cavalry: null, infantry: null, rolls: [] };

        if (group.cavalry > 0) {
            var a = rng.d6('2к6 вооружения конницы');
            var b = rng.d6('2к6 вооружения конницы');
            var sum = a + b;
            var raw = weaponFor('cavalry', terrain, sum);
            var applied = applyWeaponRestrictions(raw, 'cavalry', terrain, context);
            out.cavalry = {
                count: group.cavalry,
                weapon: applied.weapon,
                weaponName: WEAPON_NAMES[applied.weapon],
                rawWeapon: raw,
                roll: { dice: [a, b], sum: sum },
                changed: applied.changed,
                reason: applied.reason
            };
            out.rolls.push({ kind: '2d6', purpose: 'вооружение конницы', faces: [a, b], sum: sum });
        }

        if (group.infantry > 0) {
            var c = rng.d6('2к6 вооружения пехоты');
            var d = rng.d6('2к6 вооружения пехоты');
            var sum2 = c + d;
            var raw2 = weaponFor('infantry', terrain, sum2);
            var missile = null;
            if (raw2 === 'missile') {
                var m = rng.d6('к6 вида метательного оружия');
                missile = { die: m, weapon: bandOf(HUMAN_TABLES.missile, m) };
                raw2 = missile.weapon;
            }
            var applied2 = applyWeaponRestrictions(raw2, 'infantry', terrain, context);
            out.infantry = {
                count: group.infantry,
                weapon: applied2.weapon,
                weaponName: WEAPON_NAMES[applied2.weapon],
                rawWeapon: raw2,
                roll: { dice: [c, d], sum: sum2 },
                missile: missile,
                changed: applied2.changed,
                reason: applied2.reason
            };
            out.rolls.push({ kind: '2d6', purpose: 'вооружение пехоты', faces: [c, d], sum: sum2 });
            if (missile) out.rolls.push({ kind: 'd6', purpose: 'вид метательного оружия', face: missile.die });
        }
        return out;
    }

    function armorRowFor(kind, weapon) {
        if (kind === 'cavalry') {
            if (weapon === 'bow') return 'horseArchers';
            if (weapon === 'sword') return 'cavalrySwords';
            if (weapon === 'spear') return 'cavalrySpears';
        } else if (kind === 'infantry') {
            if (weapon === 'shortBow' || weapon === 'crossbow' || weapon === 'longBow') return 'footShooters';
            if (weapon === 'sword') return 'footSwords';
            if (weapon === 'spear') return 'footSpears';
            if (weapon === 'longSpear') return 'footLongSpears';
        }
        throw new Error('Нет строки доспеха для ' + kind + '/' + weapon);
    }

    function armorForRow(row, sum) {
        var armor = bandOf(HUMAN_TABLES.armor[row], sum);
        if (!armor) throw new Error('Сумма доспеха вне таблицы: ' + row + ' ' + sum);
        return armor;
    }

    function rollArmor(weapons, rng) {
        var out = { cavalry: null, infantry: null, rolls: [] };
        ['cavalry', 'infantry'].forEach(function (kind) {
            var troop = weapons[kind];
            if (!troop) return;
            var row = armorRowFor(kind, troop.weapon);
            var a = rng.d6('2к6 доспеха ' + (kind === 'cavalry' ? 'конницы' : 'пехоты'));
            var b = rng.d6('2к6 доспеха ' + (kind === 'cavalry' ? 'конницы' : 'пехоты'));
            var sum = a + b;
            var armor = armorForRow(row, sum);
            out[kind] = {
                count: troop.count,
                row: row,
                armor: armor,
                armorName: ARMOR_NAMES[armor],
                roll: { dice: [a, b], sum: sum }
            };
            out.rolls.push({ kind: '2d6', purpose: 'доспех ' + kind, faces: [a, b], sum: sum });
        });
        return out;
    }

    function isShooter(weapon) {
        return weapon === 'bow' || weapon === 'shortBow' || weapon === 'crossbow' || weapon === 'longBow';
    }

    function isPikeman(weapon) {
        return weapon === 'longSpear';
    }

    function rollShields(weapons, armor, rng) {
        var out = { cavalry: null, infantry: null, rolls: [] };
        ['cavalry', 'infantry'].forEach(function (kind) {
            var troop = weapons[kind];
            var armorRow = armor[kind];
            if (!troop || !armorRow) return;
            if (isShooter(troop.weapon)) {
                out[kind] = { status: 'none', reason: 'Стрелки щитов не носят' };
                return;
            }
            if (isPikeman(troop.weapon)) {
                out[kind] = { status: 'none', reason: 'Пикинёры щитов не носят' };
                return;
            }
            var threshold = HUMAN_TABLES.shields[armorRow.armor][kind];
            if (threshold === 'always') {
                out[kind] = { status: 'always', shields: true, threshold: 'always' };
                return;
            }
            var a = rng.d6('2к6 щитов ' + (kind === 'cavalry' ? 'конницы' : 'пехоты'));
            var b = rng.d6('2к6 щитов ' + (kind === 'cavalry' ? 'конницы' : 'пехоты'));
            var sum = a + b;
            out[kind] = {
                status: 'rolled',
                shields: sum >= threshold,
                threshold: threshold,
                roll: { dice: [a, b], sum: sum }
            };
            out.rolls.push({ kind: '2d6', purpose: 'щиты ' + kind, faces: [a, b], sum: sum });
        });
        return out;
    }

    function rollTransport(group, terrain, context, rng) {
        if (context && context.water) {
            return { mode: 'boats', appliesTo: 'all', note: 'На воде отряды передвигаются на судах.', rolls: [] };
        }
        if (terrain === 'swamp' && group.infantry > 0) {
            if (context && context.boatsAllowed === false) {
                return { mode: 'foot', appliesTo: 'infantry', note: 'Лодки недоступны по условиям местности', rolls: [] };
            }
            var face = rng.d6('к6 лодок на болоте');
            return {
                mode: face <= 2 ? 'boats' : 'foot',
                appliesTo: 'infantry',
                note: 'На болоте пехота на 1–2 (к6) передвигается на лодках',
                roll: face,
                rolls: [{ kind: 'd6', purpose: 'лодки на болоте', face: face }]
            };
        }
        return { mode: 'foot', appliesTo: 'infantry', note: null, rolls: [] };
    }

    function createGroup(opts, rng) {
        opts = opts || {};
        var terrain = opts.terrain || 'other';
        var total = opts.total;
        var totalRoll = null;
        if (total === undefined) {
            totalRoll = rollSoldierTotal(rng);
            total = totalRoll.total;
        }
        if (!isWholeNumber(total) || total < 1) throw new Error('Численность должна быть целым положительным числом');
        var group = rollComposition(terrain, total, rng);
        group.unitKind = opts.kind || 'soldiers';
        group.context = opts.context || {};
        group.totalRoll = totalRoll;
        group.rolls = [];
        if (totalRoll) {
            group.rolls.push({ kind: 'soldier-total', dice: totalRoll.dice, countDie: totalRoll.countDie, sum: totalRoll.sum });
        }
        group.rolls.push({ kind: 'composition', dice: group.compositionDice, sum: group.compositionSum });
        group.articleId = group.unitKind === 'bandits' ? 'human-bandits' : 'human-soldiers';
        group.source = 'Приложение I. Люди. ' + (group.unitKind === 'bandits' ? 'Разбойники' : group.unitKind === 'guard' ? 'Солдаты (охрана)' : 'Солдаты');
        return group;
    }

    function equipGroup(group, rng) {
        if (!group || group.status !== 'resolved') throw new Error('Сначала согласуйте состав отряда');
        if (group.cavalry + group.infantry !== group.total) throw new Error('Состав не сходится с численностью');
        var weapons = rollWeapons(group, group.terrain, group.context, rng);
        var armor = rollArmor(weapons, rng);
        var shields = rollShields(weapons, armor, rng);
        var transport = rollTransport(group, group.terrain, group.context, rng);
        var out = Object.assign({}, group, {
            weapons: weapons,
            armor: armor,
            shields: shields,
            transport: transport,
            stage: 'equipped',
            equipmentStale: false
        });
        out.rolls = (group.rolls || []).concat(weapons.rolls, armor.rolls, shields.rolls, transport.rolls);
        return out;
    }

    function generateGroup(opts, rng) {
        var group = createGroup(opts, rng);
        if (group.status !== 'resolved') return group;
        return equipGroup(group, rng);
    }

    function civilianTotalFits(kind, total) {
        if (!isWholeNumber(total)) return false;
        if (kind === 'merchants') return total >= 2 && total <= 12;
        return total >= 10 && total <= 60 && total % 10 === 0;
    }

    function civilianTotalError(kind, total) {
        if (kind === 'merchants') return new Error('Купцы с охраной: общая численность от 2 до 12 (купцы и охрана — по 1–6); указано ' + total + '.');
        if (kind === 'caravan') return new Error('Обоз: численность охраны — от 10 до 60 кратно 10; указано ' + total + '.');
        return new Error('Крестьяне: численность — от 10 до 60 кратно 10; указано ' + total + '.');
    }

    function rollCivilians(opts, rng) {
        opts = opts || {};
        var kind = opts.kind;
        var total = opts.total;
        var previous = opts.previous || null;
        var tableRoll = null;
        if (!kind) {
            var a = rng.d6('2к6 мирных жителей');
            var b = rng.d6('2к6 мирных жителей');
            var sum = a + b;
            kind = bandOf(HUMAN_TABLES.civilians, sum);
            tableRoll = { dice: [a, b], sum: sum };
        }
        if (['merchants', 'caravan', 'peasants'].indexOf(kind) < 0) throw new Error('Неизвестный вид мирных жителей: ' + kind);
        if (total !== undefined && !civilianTotalFits(kind, total)) throw civilianTotalError(kind, total);

        var base = {
            type: 'civilians',
            kind: kind,
            tableRoll: tableRoll,
            articleId: kind === 'caravan' ? 'human-caravan' : 'human-peasants',
            source: 'Приложение I. Люди. Мирные жители',
            personalProperty: { status: 'use-human-property', note: 'Личное имущество определяется отдельной процедурой «Что при человеке»' },
            money: { status: 'not-generated', note: 'Деньги входят в стоимость имущества; отдельная сумма не выдумывается' },
            rolls: tableRoll ? [{ kind: '2d6', purpose: 'вид мирных жителей', faces: tableRoll.dice, sum: tableRoll.sum }] : []
        };

        if (kind === 'merchants') {
            var known = previous && previous.kind === 'merchants' ? previous : null;
            var merchants, guards;
            if (total !== undefined) {
                if (opts.merchants !== undefined) {
                    merchants = ii5Whole(opts.merchants, 'Купцов');
                    guards = total - merchants;
                } else if (known && isWholeNumber(known.merchants) && isWholeNumber(known.guards)) {
                    merchants = known.merchants;
                    guards = total - merchants;
                    if (guards < 1 || guards > 6) {
                        // Известных купцов сохраняем, если остаток — допустимая охрана; иначе сохраняем охрану.
                        guards = known.guards;
                        merchants = total - guards;
                    }
                } else {
                    merchants = Math.min(6, Math.max(1, Math.floor(total / 2)));
                    guards = total - merchants;
                }
                if (merchants < 1 || merchants > 6 || guards < 1 || guards > 6)
                    throw new Error('Купцы: при численности ' + total + ' не получается допустимый состав (купцы и охрана — по 1–6).');
            } else {
                merchants = rng.d6('к6 купцов');
                guards = rng.d6('к6 охраны');
            }
            var trade = [];
            for (var i = 0; i < merchants; i++) {
                var kept = known && known.tradePropertyGoldPerMerchant && known.tradePropertyGoldPerMerchant[i]
                    ? known.tradePropertyGoldPerMerchant[i].gold : undefined;
                var gold = kept !== undefined ? kept : rng.d6('к6 торгового имущества купца') * 10;
                trade.push({ merchant: i + 1, gold: gold });
            }
            var guardGroup = known && known.guardGroup && isWholeNumber(known.guards) && known.guards === guards
                ? ii5Clone(known.guardGroup)
                : createGroup({ total: guards, terrain: opts.terrain || 'other', context: opts.context, kind: 'guard' }, rng);
            var out = Object.assign({}, base, {
                merchants: merchants,
                guards: guards,
                tradePropertyGoldPerMerchant: trade,
                tradePropertyGoldTotal: trade.reduce(function (s, x) { return s + x.gold; }, 0),
                guardGroup: guardGroup,
                status: guardGroup.status === 'resolved' ? 'resolved' : guardGroup.status
            });
            if (guardGroup.status === 'resolved' && guardGroup.stage !== 'equipped') out.guardGroup = equipGroup(guardGroup, rng);
            out.rolls = out.rolls.concat(guardGroup.rolls || []);
            return out;
        }

        if (kind === 'caravan') {
            if (total !== undefined) {
                var keptWagons = previous && previous.kind === 'caravan' && isWholeNumber(previous.wagons)
                    ? previous.wagons : rng.d6('к6 повозок');
                var keptCargo = previous && previous.kind === 'caravan' && previous.cargo
                    ? ii5Clone(previous.cargo) : { gold: rng.d6('к6×100 груза') * 100, status: 'trade-goods' };
                var guardsKnown = total;
                var guardGroupKnown = previous && previous.kind === 'caravan' && previous.guardGroup && isWholeNumber(previous.guards) && previous.guards === guardsKnown
                    ? ii5Clone(previous.guardGroup)
                    : createGroup({ total: guardsKnown, terrain: opts.terrain || 'other', context: opts.context, kind: 'guard' }, rng);
                var outKnown = Object.assign({}, base, {
                    wagons: keptWagons,
                    guards: guardsKnown,
                    cargo: keptCargo,
                    tradePropertyGoldTotal: keptCargo.gold,
                    guardGroup: guardGroupKnown,
                    status: guardGroupKnown.status === 'resolved' ? 'resolved' : guardGroupKnown.status
                });
                if (guardGroupKnown.status === 'resolved' && guardGroupKnown.stage !== 'equipped') outKnown.guardGroup = equipGroup(guardGroupKnown, rng);
                outKnown.rolls = outKnown.rolls.concat(guardGroupKnown.rolls || []);
                return outKnown;
            }
            var wagons = rng.d6('к6 повозок');
            var guards2 = rng.d6('к6×10 охраны') * 10;
            var cargoGold = rng.d6('к6×100 груза') * 100;
            var guardGroup2 = createGroup({ total: guards2, terrain: opts.terrain || 'other', context: opts.context, kind: 'guard' }, rng);
            var out2 = Object.assign({}, base, {
                wagons: wagons,
                guards: guards2,
                cargo: { gold: cargoGold, status: 'trade-goods' },
                tradePropertyGoldTotal: cargoGold,
                guardGroup: guardGroup2,
                status: guardGroup2.status === 'resolved' ? 'resolved' : guardGroup2.status
            });
            if (guardGroup2.status === 'resolved') out2.guardGroup = equipGroup(guardGroup2, rng);
            out2.rolls = out2.rolls.concat(guardGroup2.rolls || []);
            return out2;
        }

        var peasants = total !== undefined ? total : rng.d6('к6×10 крестьян') * 10;
        return Object.assign({}, base, {
            peasants: peasants,
            guards: 0,
            weapons: 'Ножи, кинжалы или рабочие орудия',
            status: 'resolved'
        });
    }

    function resolveCivilianGuards(civ, infantryCount, rng) {
        if (!civ || !civ.guardGroup) throw new Error('В результате нет охраны');
        var guard = civ.guardGroup;
        if (guard.stage === 'equipped') return civ;
        if (guard.status === 'needs-composition-choice') {
            guard = setComposition(guard, infantryCount);
            if (guard.status !== 'resolved') return Object.assign({}, civ, { status: guard.status, guardGroup: guard });
        }
        if (guard.status !== 'resolved') return Object.assign({}, civ, { status: guard.status, guardGroup: guard });
        var equipped = equipGroup(guard, rng);
        return Object.assign({}, civ, { status: 'resolved', guardGroup: equipped });
    }

    function rollHumanStatus(rng) {
        var a = rng.d6('2к6 общественного положения');
        var b = rng.d6('2к6 общественного положения');
        var sum = a + b;
        var status = HUMAN_TABLES.humanStatus.filter(function (s) { return sum >= s.range[0] && sum <= s.range[1]; })[0];
        if (!status) throw new Error('Сумма положения вне таблицы: ' + sum);
        return {
            status: status.id,
            name: status.name,
            monthlySilver: status.monthlySilver,
            magicThreshold: status.magicThreshold,
            sum: sum,
            dice: [a, b],
            source: 'Приложение III. Что при человеке'
        };
    }

    function humanProperty(opts, rng) {
        opts = opts || {};
        if (opts.known) {
            if (!isWholeNumber(opts.known.valueBronze) || opts.known.valueBronze < 0) {
                throw new Error('Известное имущество должно быть неотрицательным целым в бронзе');
            }
            return {
                status: 'known',
                source: 'known',
                propertyValueBronze: opts.known.valueBronze,
                propertyIncludesMoney: true,
                magicItems: (opts.known.magicItems || []).slice(),
                coins: { status: 'included-in-property' },
                rolls: [],
                note: 'Известное имущество имеет преимущество перед случайной генерацией'
            };
        }
        if (['home', 'far', 'native'].indexOf(opts.circumstance) < 0) {
            throw new Error('Обстоятельство должно быть home, far или native');
        }
        var status;
        var statusRoll = null;
        if (opts.monthlySilver != null && (!Number.isFinite(opts.monthlySilver) || opts.monthlySilver < 0))
            throw new Error('Укажите месячный доход в серебряных.');
        if (opts.monthlySilver != null && !opts.status && !opts.magicPlausible) {
            status = {id:'known',name:'Доход известен',monthlySilver:opts.monthlySilver};
        } else if (opts.status) {
            status = HUMAN_TABLES.humanStatus.filter(function (s) { return s.id === opts.status; })[0];
            if (!status) throw new Error('Неизвестное общественное положение: ' + opts.status);
        } else {
            statusRoll = rollHumanStatus(rng);
            status = HUMAN_TABLES.humanStatus.filter(function (s) { return s.id === statusRoll.status; })[0];
        }

        var monthlyBronze = (opts.monthlySilver ?? status.monthlySilver) * 100;
        var dailyBronze = Math.floor(monthlyBronze / 30);
        var propertyRoll = null;
        var propertyValue;
        if (opts.circumstance === 'home') {
            var h = rng.d6('к6 имущества дома');
            propertyRoll = { dice: [h], sum: h };
            propertyValue = monthlyBronze * h;
        } else if (opts.circumstance === 'far') {
            var f1 = rng.d6('2к6 имущества в дальнем путешествии');
            var f2 = rng.d6('2к6 имущества в дальнем путешествии');
            propertyRoll = { dice: [f1, f2], sum: f1 + f2 };
            propertyValue = Math.floor(monthlyBronze * (f1 + f2) / 30);
        } else {
            var n = rng.d6('к6 имущества в родных местах');
            propertyRoll = { dice: [n], sum: n };
            propertyValue = Math.floor(monthlyBronze * n / 30);
        }

        var magicItem;
        if (opts.magicPlausible === true) {
            var m1 = rng.d6('2к6 магического предмета при человеке');
            var m2 = rng.d6('2к6 магического предмета при человеке');
            var check = m1 + m2;
            magicItem = check >= status.magicThreshold
                ? { status: 'present', check: check, threshold: status.magicThreshold, category: 'pending', generator: 'II.3', properties: null }
                : { status: 'none', check: check, threshold: status.magicThreshold };
        } else if (opts.magicPlausible === false) {
            magicItem = { status: 'none', reason: 'Владение магическим предметом неправдоподобно' };
        } else {
            magicItem = { status: 'needs-decision', reason: 'Правдоподобие владения магическим предметом определяет Рефери' };
        }

        var result = {
            status: 'resolved',
            source: 'Приложение III. Что при человеке',
            socialStatus: status.id,
            socialStatusName: status.name,
            monthlyIncomeSilver: monthlyBronze / 100,
            dailyIncomeBronze: dailyBronze,
            circumstance: opts.circumstance,
            propertyValueBronze: propertyValue,
            propertyIncludesMoney: true,
            coins: { status: 'included-in-property', note: 'Стоимость имущества не равна отдельной сумме наличных денег' },
            magicItem: magicItem,
            statusRoll: statusRoll,
            propertyRoll: propertyRoll,
            rolls: []
        };
        if (statusRoll) result.rolls.push({ kind: '2d6', purpose: 'общественное положение', faces: statusRoll.dice, sum: statusRoll.sum });
        result.rolls.push({ kind: propertyRoll.dice.length === 2 ? '2d6' : 'd6', purpose: 'имущество', faces: propertyRoll.dice, sum: propertyRoll.sum });
        if (magicItem && magicItem.check !== undefined) {
            result.rolls.push({ kind: '2d6', purpose: 'магический предмет', sum: magicItem.check });
        }
        if (opts.foundCoinsBronze !== undefined) {
            if (!isWholeNumber(opts.foundCoinsBronze) || opts.foundCoinsBronze < 0) throw new Error('Найденные деньги должны быть неотрицательным целым');
            result.foundCoinsBronze = opts.foundCoinsBronze;
            if (opts.circumstance === 'home') {
                result.remainingPropertyBronze = Math.max(0, propertyValue - opts.foundCoinsBronze);
                result.deductedFromProperty = Math.min(propertyValue, opts.foundCoinsBronze);
            } else {
                result.deductionNote = 'Вычитание найденных денег относится к домашнему имуществу';
            }
        }
        return result;
    }

    function magicItemCategory(typeRoll) {
        if (typeRoll <= 2) return 'amulet';
        if (typeRoll <= 5) return 'talisman';
        return 'artifact';
    }

    function rollMagicItem(owner, threshold, rng, withType) {
        var a = rng.d6('2к6 магического предмета ' + owner);
        var b = rng.d6('2к6 магического предмета ' + owner);
        var check = a + b;
        if (check < threshold) {
            return { status: 'none', owner: owner, check: check, threshold: threshold };
        }
        var out = { status: 'present', owner: owner, check: check, threshold: threshold, generator: 'II.3', properties: null };
        if (withType) {
            var typeRoll = rng.d6('к6 вида магического предмета ' + owner);
            out.typeRoll = typeRoll;
            out.category = magicItemCategory(typeRoll);
        } else {
            out.category = 'pending';
        }
        return out;
    }

    function rollSpellcaster(opts, rng) {
        opts = opts || {};
        var intRoll = rng.d6('к6 Ума Заклинателя');
        var int;
        var initialPN;
        if (intRoll <= 3) { int = 10; initialPN = 3; }
        else if (intRoll <= 5) { int = 11; initialPN = 4; }
        else { int = 12; initialPN = 5; }

        var pnA = rng.d6('2к6 Предела Напряжения');
        var pnB = rng.d6('2к6 Предела Напряжения');
        var pnRoll = pnA + pnB;
        var pn = initialPN + (pnRoll - 2) * 3;

        var fA = rng.d6('2к6 дополнительных формул');
        var fB = rng.d6('2к6 дополнительных формул');
        var formulaRoll = fA + fB;
        var extra = (formulaRoll - 2) * 2;

        var pathRoll = null;
        var traditionRoll = null;
        var path = 'undefined';
        var tradition = null;
        if (extra > 0) {
            pathRoll = rng.d6('к6 колдовского пути');
            if (pathRoll <= 2) { path = 'light'; tradition = 'light'; }
            else if (pathRoll <= 4) {
                path = 'independent';
                traditionRoll = rng.d6('к6 чужой традиции');
                tradition = traditionRoll <= 3 ? 'light' : 'dark';
            } else { path = 'dark'; tradition = 'dark'; }
        }

        var ridingRoll = rng.d2d6('2к6 верховой езды');
        var riding = ridingRoll >= 8;
        var companions = rng.d3('к3 Воина');
        var armedCompanions = opts.armedCompanions === undefined ? companions : opts.armedCompanions;
        if (!isWholeNumber(armedCompanions) || armedCompanions < 0 || armedCompanions > companions) {
            throw new Error('Число вооружённых спутников должно быть от 0 до числа спутников');
        }

        var selfItem = rollMagicItem('spellcaster', 9, rng, true);
        var companionItems = [];
        for (var i = 0; i < armedCompanions; i++) {
            companionItems.push(rollMagicItem('companion-' + (i + 1), 9, rng, true));
        }

        var ownGroup = null;
        var foreignGroup = null;
        if (path === 'light') { ownGroup = 'light'; foreignGroup = 'special'; }
        else if (path === 'dark') { ownGroup = 'dark'; foreignGroup = 'special'; }
        else if (path === 'independent') { ownGroup = 'special'; foreignGroup = tradition; }

        var ownCount = extra > 0 ? extra / 2 : 0;
        var commonCount = extra > 0 ? Math.ceil(extra / 4) : 0;
        var foreignCount = extra > 0 ? extra - ownCount - commonCount : 0;

        var ownCandidates = ownGroup ? formulasFilter({ group: ownGroup, path: path, tradition: tradition, pn: pn }) : [];
        var commonCandidates = formulasFilter({ group: 'common', path: path, tradition: tradition, pn: pn });
        var foreignCandidates = foreignGroup ? formulasFilter({ group: foreignGroup, path: path, tradition: tradition, pn: pn }) : [];

        var issues = [];
        if (ownCandidates.length < ownCount) issues.push({ code: 'own-shortage', group: ownGroup, required: ownCount, available: ownCandidates.length });
        if (commonCandidates.length < commonCount) issues.push({ code: 'common-shortage', group: 'common', required: commonCount, available: commonCandidates.length });
        if (foreignCandidates.length < foreignCount) issues.push({ code: 'foreign-shortage', group: foreignGroup, required: foreignCount, available: foreignCandidates.length });

        var initial = {
            required: 3,
            limit: 3,
            candidates: initialCommonCandidates(),
            selected: opts.initialCommon || [],
            requiresReferee: true
        };
        if (opts.initialCommon) {
            initial.validation = validateInitialCommon(opts.initialCommon, pn, path, tradition);
            if (!initial.validation.valid) {
                issues.push({ code: 'initial-common', issues: initial.validation.issues });
            }
        }

        var rolls = [
            { kind: 'd6', purpose: 'Ум', face: intRoll },
            { kind: '2d6', purpose: 'Предел Напряжения', faces: [pnA, pnB], sum: pnRoll },
            { kind: '2d6', purpose: 'дополнительные формулы', faces: [fA, fB], sum: formulaRoll }
        ];
        if (pathRoll !== null) rolls.push({ kind: 'd6', purpose: 'колдовской путь', face: pathRoll });
        if (traditionRoll !== null) rolls.push({ kind: 'd6', purpose: 'чужая традиция', face: traditionRoll });
        rolls.push({ kind: '2d6', purpose: 'верховая езда', sum: ridingRoll });
        rolls.push({ kind: 'd3', purpose: 'спутники', face: companions });

        return {
            type: 'spellcaster',
            status: issues.length ? 'needs-referee' : 'needs-formula-selection',
            requiresRefereeSelection: true,
            articleId: 'human-spellcaster',
            source: 'Приложение I. Люди. Заклинатель',
            int: int,
            intRoll: intRoll,
            initialPN: initialPN,
            pn: pn,
            pnRoll: pnRoll,
            pnDice: [pnA, pnB],
            formulaRoll: formulaRoll,
            formulaDice: [fA, fB],
            extraFormulas: extra,
            path: path,
            pathRoll: pathRoll,
            tradition: tradition,
            traditionRoll: traditionRoll,
            pathDefined: extra > 0,
            allocation: {
                own: { group: ownGroup, count: ownCount },
                common: { group: 'common', count: commonCount },
                foreign: { group: foreignGroup, count: foreignCount }
            },
            candidates: {
                own: ownCandidates,
                common: commonCandidates,
                foreign: foreignCandidates
            },
            initialCommon: initial,
            issues: issues,
            riding: riding,
            ridingRoll: ridingRoll,
            companions: companions,
            armedCompanions: armedCompanions,
            magicItems: { self: selfItem, companions: companionItems },
            rolls: rolls
        };
    }

    function humanCard(opts) {
        opts = opts || {};
        return {
            type: 'human',
            articleId: 'human',
            source: 'Приложение I. Люди. Человек',
            wounds: 3,
            attacks: { min: 1, max: 1, text: 'по оружию' },
            morale: 0,
            speed: { ground: { walk: 12, run: 24 } },
            occupation: opts.occupation || 'решение Рефери',
            training: opts.training || 'решение Рефери',
            property: opts.property || { status: 'use-human-property' },
            intentions: opts.intentions || 'решение Рефери',
            reaction: (!opts.intentions || opts.intentions === 'неизвестны' || opts.intentions === 'unknown')
                ? 'только при неизвестных намерениях'
                : null
        };
    }

    function groupCard(group) {
        if (!group) return null;
        if (group.type === 'spellcaster') {
            return {
                type: 'spellcaster',
                articleId: group.articleId,
                int: group.int,
                pn: group.pn,
                path: group.path,
                tradition: group.tradition,
                companions: group.companions,
                riding: group.riding,
                magicItems: group.magicItems,
                formulaSelection: {
                    requiresReferee: true,
                    initialCommonCandidates: group.initialCommon.candidates.length,
                    own: group.allocation.own,
                    common: group.allocation.common,
                    foreign: group.allocation.foreign,
                    issues: group.issues
                },
                source: group.source
            };
        }
        if (group.type === 'civilians') {
            return {
                type: 'civilians',
                articleId: group.articleId,
                kind: group.kind,
                merchants: group.merchants || 0,
                guards: group.guards || 0,
                wagons: group.wagons || 0,
                peasants: group.peasants || 0,
                cargo: group.cargo || null,
                tradePropertyGoldTotal: group.tradePropertyGoldTotal || 0,
                personalProperty: group.personalProperty,
                money: group.money,
                guardCard: group.guardGroup ? groupCard(group.guardGroup) : null,
                source: group.source
            };
        }
        return {
            type: 'military',
            articleId: group.articleId,
            unitKind: group.unitKind,
            total: group.total,
            composition: {
                kind: group.kind,
                cavalry: group.cavalry,
                infantry: group.infantry,
                leadersIncluded: true,
                choice: group.choice || null,
                allowedInfantry: group.allowedInfantry || null
            },
            weapons: group.weapons || null,
            armor: group.armor || null,
            shields: group.shields || null,
            transport: group.transport || null,
            immediateParticipants: group.total,
            decisions: group.issue ? [group.issue] : (group.allowedInfantry ? ['Выбор целочисленного состава'] : []),
            source: group.source
        };
    }

    // <<< II.2 HUMAN PROCEDURES <<<

    // >>> II.3A TREASURES >>>
    // ---------- treasures (II.3a) ----------

    // Table «Что лежит в логове»: row = second d6, column = first d6.
    var CACHE_TABLE = [
        ['Б', 'Б', 'Б', 'Б', 'Б+С', 'Б'],
        ['Б', '2Б', 'Б', 'Б+Т', 'Б+С', 'Б'],
        ['Б', 'Б', '2Б', 'Б+С', 'С', 'С'],
        ['Б', 'Б+С', 'С', '2С', 'С+К', 'Т'],
        ['Б', 'С', 'К', 'З', 'З+К', 'Ещё 2'],
        ['Б+П', 'Б', 'С', 'З', 'Ещё 2', 'Ещё 3']
    ];

    var THING_TABLE = [
        ['Гобелен', 'Бочонок', 'Утварь', 'Оружие', 'Седло', 'Одежда'],
        ['Скульптура', 'Картина', 'Мебель', 'Бивень', 'Бочонок', 'Документ'],
        ['Одежда', 'Седло', 'Гобелен', 'Скульптура', 'Картина', 'Книга']
    ];

    var THING_LOAD = {
        'Гобелен': 2, 'Скульптура': 4, 'Картина': 2, 'Утварь': 1,
        'Мебель': 4, 'Оружие': null, 'Седло': 2, 'Одежда': 1,
        'Бивень': 3, 'Бочонок': 2
    };

    var WEAPON_PRICE_SILVER = { dagger: 2, sword: 7, axe: 3 };
    var WEAPON_NAMES_RU = { dagger: 'Кинжал', sword: 'Меч', axe: 'Топор' };

    var JEWELRY_TABLE = [
        { name: 'Кольцо', multiplier: 1 },
        { name: 'Пара серёг', multiplier: 1 },
        { name: 'Брошь или застёжка', multiplier: 2 },
        { name: 'Браслет', multiplier: 3 },
        { name: 'Ожерелье или цепь', multiplier: 4 },
        { name: 'Диадема или венец', multiplier: 6 }
    ];

    var GEM_TABLE = [
        { min: 1, max: 3, name: 'Рубин', multiplier: 100 },
        { min: 4, max: 5, name: 'Изумруд', multiplier: 200 },
        { min: 6, max: 6, name: 'Алмаз', multiplier: 500 }
    ];

    var BUYERS = {
        settlement: { name: 'Житель поселения', factor: [1, 2] },
        merchant: { name: 'Купец или мастер', factor: [3, 4] },
        customer: { name: 'Заказчик', factor: [1, 1] }
    };

    function coinLoad(totalCoins) {
        if (!isWholeNumber(totalCoins) || totalCoins < 0) throw new Error('Монеты должны быть неотрицательным целым');
        return Math.ceil(totalCoins / 200);
    }

    function coinValue(coins) {
        coins = coins || {};
        return (coins.bronze || 0) + (coins.silver || 0) * 100 + (coins.gold || 0) * 10000;
    }

    function coinBreakdown(bronze) {
        if (!isWholeNumber(bronze) || bronze < 0) throw new Error('Стоимость должна быть неотрицательным целым в бронзе');
        return {
            gold: Math.floor(bronze / 10000),
            silver: Math.floor((bronze % 10000) / 100),
            bronze: bronze % 100
        };
    }

    function silverToBronze(silver) {
        if (typeof silver !== 'number' || !isFinite(silver) || silver < 0) throw new Error('Серебро должно быть неотрицательным числом');
        return Math.round(silver * 100);
    }

    function gemLoad(totalGems) {
        if (!isWholeNumber(totalGems) || totalGems < 0) throw new Error('Самоцветы должны быть неотрицательным целым');
        return Math.ceil(totalGems / 12);
    }

    function saleValue(valueBronze, buyer, market = 1) {
        if (!isWholeNumber(valueBronze) || valueBronze < 0) throw new Error('Стоимость должна быть неотрицательным целым в бронзе');
        var b = BUYERS[buyer];
        if (!b) throw new Error('Неизвестный покупатель: ' + buyer);
        // Сохраняем десятичную запись рынка до единственного округления вниз.
        const match = /^(\d*)(?:[.,](\d*))?(?:e([+-]?\d+))?$/i.exec(String(market).trim());
        const invalid = () => new Error('Множитель рынка от 0,2 до 5.');
        if (!match || !Number.isSafeInteger(valueBronze)) throw invalid();
        const fraction = match[2] || '';
        const shift = Number(match[3] || 0)-fraction.length;
        if (Math.abs(shift)>1000 || match[1].length+fraction.length>1000) throw invalid();
        const numerator = BigInt(match[1]+fraction)*10n**BigInt(Math.max(0,shift));
        const denominator = 10n**BigInt(Math.max(0,-shift));
        if (numerator*5n<denominator || numerator>denominator*5n) throw invalid();
        return Number(BigInt(valueBronze)*numerator*BigInt(b.factor[0])/(denominator*BigInt(b.factor[1])));
    }

    function parseCacheCell(text) {
        var out = { text: text, coins: [], gems: false, thing: false, magic: false, extra: 0 };
        if (/Ещё\s*2/.test(text)) out.extra = 2;
        if (/Ещё\s*3/.test(text)) out.extra = 3;
        out.gems = /К/.test(text);
        out.thing = /Т/.test(text);
        out.magic = /П/.test(text);
        var re = /([2]?)([БСЗ])/g;
        var m;
        while ((m = re.exec(text))) {
            out.coins.push({ metal: m[2] === 'Б' ? 'bronze' : m[2] === 'С' ? 'silver' : 'gold', multiplier: m[1] ? Number(m[1]) : 1 });
        }
        return out;
    }

    function cacheCoinValues(col, row, parsed) {
        parsed = parsed || parseCacheCell(CACHE_TABLE[row - 1][col - 1]);
        var product = (col === 6 ? 0 : col) * (row === 6 ? 0 : row);
        var out = { bronze: 0, silver: 0, gold: 0 };
        parsed.coins.forEach(function (c) {
            var amount = product * (c.metal === 'gold' ? 1 : 30) * c.multiplier;
            out[c.metal] += amount;
        });
        return out;
    }

    function cacheCell(col, row) {
        if (col < 1 || col > 6 || row < 1 || row > 6) throw new Error('к6 вне диапазона');
        return { col: col, row: row, text: CACHE_TABLE[row - 1][col - 1], parsed: parseCacheCell(CACHE_TABLE[row - 1][col - 1]), coins: cacheCoinValues(col, row) };
    }

    function rollGem(rng) {
        var typeRoll = rng.d6('к6 вида самоцвета');
        var type = GEM_TABLE.filter(function (g) { return typeRoll >= g.min && typeRoll <= g.max; })[0];
        var valueRoll = rng.d6('к6 стоимости самоцвета');
        var valueSilver = (valueRoll - 1) * type.multiplier;
        return {
            kind: 'gem',
            name: type.name,
            typeRoll: typeRoll,
            valueRoll: valueRoll,
            valueSilver: valueSilver,
            valueBronze: valueSilver * 100,
            flawed: valueSilver === 0,
            load: null,
            properties: { known: ['вид', 'стоимость', 'изъян'], unknown: [] },
            source: 'Приложение III. Самоцветы'
        };
    }

    function rollGems(count, rng) {
        var list = [];
        for (var i = 0; i < count; i++) list.push(rollGem(rng));
        return {
            kind: 'gems',
            count: count,
            items: list,
            valueSilver: list.reduce(function (s, g) { return s + g.valueSilver; }, 0),
            valueBronze: list.reduce(function (s, g) { return s + g.valueBronze; }, 0),
            load: gemLoad(count),
            flawed: list.filter(function (g) { return g.flawed; }).length,
            source: 'Приложение III. Самоцветы'
        };
    }

    function rollBasePrice(rng) {
        var sum = rng.d2d6('2к6 базовой цены');
        if (sum === 12) {
            var extra = rng.d6('к6 особой цены');
            var silver = extra <= 3 ? 100 : (extra <= 5 ? 200 : 500);
            return { sum: sum, extraRoll: extra, bronze: silver * 100, silver: silver };
        }
        var bronzeTable = [0, 0, 1, 5, 10, 25, 50, 100, 500, 1000, 2500, 5000];
        var bronze = bronzeTable[sum];
        return { sum: sum, bronze: bronze, silver: bronze / 100 };
    }

    function rollBarrel(rng) {
        var sum = rng.d2d6('2к6 бочонка');
        var content;
        var valueSilver = 0;
        var rolls = [];
        if (sum === 2) {
            var a = rng.d2d6('2к6 духов'); valueSilver = a * 5; content = 'Духи'; rolls.push(a);
        } else if (sum === 3) { valueSilver = 200; content = 'Амбра'; }
        else if (sum === 4) { valueSilver = 100; content = 'Пряности'; }
        else if (sum <= 6) { valueSilver = 10; content = 'Соль'; }
        else if (sum <= 8) { var w = rng.d6('к6 вина'); valueSilver = w; content = 'Вино'; rolls.push(w); }
        else if (sum === 9) { valueSilver = 1; content = 'Эль'; }
        else if (sum === 10) { valueSilver = 1; content = 'Медь'; }
        else if (sum === 11) { valueSilver = 0.04; content = 'Железо'; }
        else { var s = rng.d6('к6 духов'); valueSilver = s * 15; content = 'Духи'; rolls.push(s); }
        var bronze = Math.round(valueSilver * 100);
        return {
            kind: 'thing',
            name: 'Бочонок',
            content: content,
            valueSilver: valueSilver,
            valueBronze: bronze,
            load: THING_LOAD['Бочонок'],
            loadKnown: true,
            barrelRoll: sum,
            barrelSubRolls: rolls,
            properties: { known: ['содержимое', 'цена', 'нагрузка'], unknown: [] },
            source: 'Приложение III. Прочие сокровища. Бочонок'
        };
    }

    function rollThing(rng) {
        var col = rng.d6('к6 столбца прочих сокровищ');
        var row = rng.d3('к3 строки прочих сокровищ');
        var kind = THING_TABLE[row - 1][col - 1];
        var item = {
            kind: 'thing',
            name: kind,
            colRoll: col,
            rowRoll: row,
            valueBronze: 0,
            load: THING_LOAD[kind],
            loadKnown: THING_LOAD[kind] !== null,
            properties: { known: ['вид', 'стоимость', 'нагрузка'], unknown: ['история и ценность'] },
            source: 'Приложение III. Прочие сокровища'
        };

        if (kind === 'Книга') return bookItem(rng);
        if (kind === 'Документ') return rng.d2d6('Вид документа') >= 9 ? mapItem(rng) : documentItem(rng);
        if (kind === 'Бивень') {
            var iv = rng.d6('к6 бивня');
            item.valueSilver = iv * 10 * 100;
            item.valueBronze = iv * 10 * 100 * 100;
            item.ivoryRoll = iv;
            item.notes = ['Бивень: к6 × 10 золотых вместо базовой цены'];
            return item;
        }
        if (kind === 'Бочонок') {
            var b = rollBarrel(rng);
            b.colRoll = col;
            b.rowRoll = row;
            return b;
        }

        var base = rollBasePrice(rng);
        item.basePrice = base;
        var multiplier = 1;
        if (kind === 'Гобелен' || kind === 'Скульптура') {
            var m = rng.d6('к6 множителя ' + kind.toLowerCase());
            multiplier = Math.max(1, 2 * (m - 1));
            item.multiplierRoll = m;
            if (kind === 'Скульптура' && multiplier === 8) {
                var d3 = rng.d3('к3 уточнения скульптуры');
                item.sculptureClarifyRoll = d3;
                if (d3 === 3) multiplier = 9;
            }
        } else if (kind === 'Картина') {
            var p = rng.d2d6('2к6 множителя картины');
            multiplier = Math.max(2, 2 * (p - 2));
            item.multiplierRoll = p;
        } else if (kind === 'Утварь' || kind === 'Мебель') {
            var u = rng.d6('к6 множителя ' + kind.toLowerCase());
            multiplier = u <= 2 ? 1 : (u <= 4 ? 2 : (u === 5 ? 3 : 4));
            item.multiplierRoll = u;
        } else if (kind === 'Оружие') {
            var w = rng.d3('к3 вида украшенного оружия');
            var weapon = w === 1 ? 'dagger' : (w === 2 ? 'sword' : 'axe');
            item.weapon = weapon;
            item.weaponName = WEAPON_NAMES_RU[weapon];
            item.weaponBaseSilver = WEAPON_PRICE_SILVER[weapon];
            item.load = weapon === 'dagger' ? 0.5 : 1;
            item.loadKnown = true;
            item.loadNote = 'По оружию';
            multiplier = 0.5;
            item.multiplierRoll = w;
        }
        if (kind === 'Мебель') {
            item.requiresTwoBearers = true;
            item.note = 'Мебель требует двух носильщиков; крупные находки могут потребовать повозки';
        }
        item.multiplier = multiplier;
        item.valueSilver = base.silver * multiplier + (kind === 'Оружие' ? WEAPON_PRICE_SILVER[item.weapon] : 0);
        item.valueBronze = Math.floor(item.valueSilver * 100);

        if (kind === 'Гобелен' && item.valueSilver >= 5000) {
            item.special = {
                name: 'Волшебный гобелен',
                effect: 'Пока не повешен, остаётся чёрным; повешенный показывает события, которые произойдут с хозяином жилища через час.'
            };
        }
        if (kind === 'Картина' && item.valueSilver >= 9000) {
            item.special = {
                name: 'Картина-проход',
                effect: 'Служит проходом в изображённый мир; Заклинатель распознаёт проход, остальные делают спасбросок 10+ и при провале исчезают в картине. Место назначения и возвращение определяет Рефери.'
            };
        }
        if (kind === 'Скульптура' && item.valueSilver >= 4500) {
            var affRoll = rng.d6('к6 принадлежности статуи');
            var affiliation = affRoll <= 2 ? 'light' : (affRoll === 3 ? 'neutral' : (affRoll === 4 ? 'none' : 'dark'));
            item.special = {
                name: item.valueSilver >= 5000 ? 'Статуя божества' : 'Статуя малой силы',
                deity: item.valueSilver >= 5000,
                affiliation: affiliation,
                saveThreshold: item.valueSilver >= 5000 ? 10 : 9,
                effectTable: 'к6: 1–2 оглушение к3 раунда; 3 оглушение и ранение; 4 оглушение, ранение и паралич к3; 5 смерть; 6 смена принадлежности',
                note: 'Приблизившиеся на 3 м существа иной принадлежности делают спасбросок; статуя без принадлежности не воздействует.'
            };
        }
        return item;
    }

    function rollJewelry(rng, opts) {
        opts = opts || {};
        var typeRoll = rng.d6('к6 вида украшения');
        var type = JEWELRY_TABLE[typeRoll - 1];
        var base = rollBasePrice(rng);
        var gemRoll = rng.d6('к6 камней украшения');
        var gemCount = gemRoll <= 3 ? 0 : (gemRoll <= 5 ? 1 : rng.d3('к3 камней украшения'));
        var gems = rollGems(gemCount, rng);
        var valueBronze = base.bronze * type.multiplier + gems.valueBronze;
        var specialMultiplier = opts.specialMultiplier || 1;
        valueBronze = Math.floor(valueBronze * specialMultiplier);
        return {
            kind: 'jewelry',
            name: type.name,
            typeRoll: typeRoll,
            multiplier: type.multiplier,
            basePrice: base,
            gemRoll: gemRoll,
            gems: gems,
            valueBronze: valueBronze,
            valueSilver: valueBronze / 100,
            specialMultiplier: specialMultiplier,
            load: { status: 'referee', note: 'Нагрузка определяется по размерам украшения' },
            properties: { known: ['вид', 'базовая цена', 'камни', 'итоговая цена'], unknown: ['нагрузка'] },
            source: 'Приложение III. Украшения'
        };
    }

    // ---------- magic items ----------

    var MAGIC_RULES = {
        force: [
            { id: 'ordinary', name: 'Обычные', cost: 6, save: '8+', protectionMod: 0 },
            { id: 'strong', name: 'Сильные', cost: 9, save: '9+', protectionMod: -1 },
            { id: 'great', name: 'Великие', cost: 13, save: '10+', protectionMod: -2 }
        ],
        protection: [
            { max: 2, result: 'Полное действие Чар и осложнение' },
            { min: 3, max: 5, result: 'Полное действие Чар' },
            { min: 6, max: 8, result: 'Частичная защита' },
            { min: 9, max: 11, result: 'Полная защита' },
            { min: 12, result: 'Полная защита с преимуществом' }
        ],
        storedMagic: [
            'Одно применение помогающего предмета поглощает до 3 единиц вновь возникающего Напряжения, если не указано иначе',
            'Предмет не увеличивает личный Предел Напряжения, не снимает накопленного Напряжения и не даёт отсутствующих знаний',
            'Для одного сотворения используют только один помогающий предмет',
            'Расход учитывается в начале подготовки и не возвращается при срыве или неудаче',
            'При достигнутом Пределе Напряжения можно сотворить формулу, если предмет поглощает всю её фактическую стоимость'
        ],
        specialPenetration: 'Зачарованный доспех или щит позволяет сделать БЗ: 2к6 + М на 9+; М=0 также даёт это право',
        source: 'Приложение III. Как читать свойства'
    };

    var MAGIC_FIND_TABLE = [
        { min: 1, max: 2, category: 'sword' },
        { min: 3, max: 3, category: 'armor' },
        { min: 4, max: 4, category: 'amulet' },
        { min: 5, max: 5, category: 'talisman' },
        { min: 6, max: 6, category: 'artifact' }
    ];

    var SWORD_GIFTS = {
        1: { id: 'indestructible', name: 'Несокрушимый', d: 1, affiliation: 'neutral', effect: 'Клинок невозможно сломать или изменить его форму и свойства даже магией.' },
        2: { id: 'light', name: 'Свет', d: 2, affiliation: 'light', effect: 'Обнажённый меч освещает пространство в радиусе 3 м и рассеивает магическую Тьму, в которой его обнажили.' },
        3: { id: 'lightning', name: 'Молния', d: 3, affiliation: null, effect: 'Трижды в день поражает видимую цель молнией; при провале спасброска 8+ цель погибает.' },
        4: { id: 'invisibility', name: 'Невидимость', d: 4, affiliation: null, effect: 'Пока меч обнажён, на владельца действует Невидимость.' },
        5: { id: 'traveler', name: 'Путник', d: 5, affiliation: null, effect: 'Удваивает обычную дневную дальность путешествия владельца и его скакуна без форсированного перехода.' },
        6: { id: 'stone', name: 'Пронзание камня', d: 6, affiliation: null, effect: 'Дважды в день позволяет при касании разрушить до 0,28 м³ камня за одну минуту.' },
        7: { id: 'arrows', name: 'Расщепление стрел', d: 7, affiliation: null, effect: 'Автоматически уничтожает направленные во владельца стрелы, болты и прочие метательные снаряды, включая Эльфийские стрелы.' },
        8: { id: 'death', name: 'Меч смерти', d: 8, affiliation: 'dark', effect: 'Обладает особым пробитием. После попадания, не предотвращённого БЗ, жертва делает спасбросок 8+; при провале погибает, при успехе не получает ранений.' },
        9: { id: 'spell', name: 'Меч заклинаний', d: 9, affiliation: null, effect: 'Даёт Заклинателю отдельный запас Напряжения, равный половине личного Предела с округлением вверх; спасброски против Чар владельца получают −1. Носитель без колдовства получает +1 к спасброскам против Чар.' },
        10: { id: 'lifesaver', name: 'Спаситель жизни', d: 10, affiliation: 'light', effect: 'При достижении положительного предела ранений владелец остаётся жив, но недееспособен, пока меч при нём; новое ранение или утрата меча убивают.' },
        11: { id: 'dispel', name: 'Рассеиватель магии', d: 11, affiliation: null, effect: 'При завершении враждебных Чар, Песни или Руны исполнитель делает спасбросок 8+; при провале воздействие рассеивается. Касанием клинка можно применить Рассеивание магии.' },
        12: { id: 'resurrection', name: 'Воскрешение мёртвых', d: 12, affiliation: 'light', effect: 'Раз в день при касании возвращает к жизни Персонажа, погибшего не более минуты назад; у воскресшего одно ранение в запасе.' },
        13: { id: 'soulreaver', name: 'Рассекатель душ', d: 13, affiliation: 'dark', effect: 'Обладает особым пробитием. После попадания, не предотвращённого БЗ, жертва делает спасбросок 8+; при провале лишается души и погибает. Каждая поглощённая душа увеличивает Силу владельца на 10% на 6 раундов.' }
    };

    var SWORD_BANS = [
        { min: 2, max: 6, text: 'Нет' },
        { min: 7, max: 8, text: 'Меч не выходит из ножен против приверженцев своей стороны' },
        { min: 9, max: 9, text: 'При попытке ударить союзника, друга или приверженца своей стороны меч обращает Б против владельца' },
        { min: 10, max: 10, text: 'Не ранит драконов при нечётном броске к6, фэйри — при чётном' },
        { min: 11, max: 11, text: 'Б действует только против Света на 1–3 (к6), только против Тьмы на 4–6' },
        { min: 12, max: 99, text: 'Б действует только против разумных существ' }
    ];

    function swordBanText(value) {
        var row = SWORD_BANS.filter(function (b) { return value >= b.min && value <= b.max; })[0];
        return row ? row.text : 'Нет';
    }

    function rollSwordGift(rng) {
        var outer = rng.d6('к6 дара меча');
        if (outer <= 3) return { roll: outer, gift: null, d: 0 };
        var inner = rng.d2d6('2к6 дара меча');
        var giftId;
        if (inner === 9) {
            var sub = rng.d6('к6 уточнения дара 9');
            giftId = sub <= 3 ? 8 : 9;
        } else if (inner === 10) {
            var sub2 = rng.d6('к6 уточнения дара 10');
            giftId = sub2 <= 3 ? 10 : 11;
        } else if (inner === 11) {
            giftId = 12;
        } else if (inner === 12) {
            giftId = 13;
        } else {
            giftId = inner - 1;
        }
        var gift = SWORD_GIFTS[giftId];
        if (!gift) throw new Error('Нет дара меча для 2к6=' + inner);
        return { roll: outer, innerRoll: inner, gift: gift, d: gift.d };
    }

    function rollSwordAffiliation(rng) {
        var r = rng.d3('к3 принадлежности меча');
        return r === 1 ? 'light' : (r === 2 ? 'neutral' : 'dark');
    }

    function rollSword(opts, rng) {
        opts = opts || {};
        var bRoll = rng.d6('к6 боевой прибавки меча');
        var b = bRoll <= 3 ? 0 : (bRoll <= 5 ? 1 : 2);
        var bExtra = null;
        if (bRoll === 6) {
            bExtra = rng.d6('к6 повторной шестёрки Б');
            if (bExtra === 6) b = 3;
        }
        var intRoll = rng.d2d6('2к6 Интеллекта меча');
        var int = intRoll <= 7 ? 1 : (intRoll <= 9 ? 2 : (intRoll === 10 ? 3 : (intRoll === 11 ? 4 : 5)));
        var metalRoll = rng.d6('к6 металла меча');
        var metal = metalRoll <= 2 ? 'nonferrous' : 'steel';
        var giftRoll;
        if (opts.giftId !== undefined) {
            var forcedGift = SWORD_GIFTS[opts.giftId];
            if (!forcedGift) throw new Error('Неизвестный дар меча: ' + opts.giftId);
            giftRoll = { forced: true, innerRoll: opts.giftId, gift: forcedGift, d: forcedGift.d };
        } else {
            giftRoll = rollSwordGift(rng);
        }
        var affiliation = giftRoll.gift && giftRoll.gift.affiliation ? giftRoll.gift.affiliation : rollSwordAffiliation(rng);
        var banRoll = rng.d2d6('2к6 запрета меча') + (giftRoll.d > 0 ? 2 : 0);
        var ban = swordBanText(banRoll);
        var banApplicable = true;
        if (banRoll >= 7 && banRoll <= 8 && affiliation === 'neutral') banApplicable = false;
        var will = b * int + giftRoll.d + (affiliation === 'dark' ? 5 : (affiliation === 'light' ? -10 : 0));
        return {
            kind: 'sword',
            name: opts.name || { status: 'referee' },
            formerOwner: opts.formerOwner || { status: 'referee' },
            purpose: opts.purpose || { status: 'referee' },
            history: opts.history || { status: 'referee' },
            b: b,
            bRoll: bRoll,
            bExtraRoll: bExtra,
            int: int,
            intRoll: intRoll,
            metal: metal,
            metalName: metal === 'nonferrous' ? 'Цветной металл' : 'Сталь',
            gift: giftRoll.gift,
            giftRoll: giftRoll,
            affiliation: affiliation,
            ban: ban,
            banRoll: banRoll,
            banApplicable: banApplicable,
            will: will,
            load: metal === 'nonferrous' ? { status: 'half', value: 0.5, note: 'Два таких меча занимают один предмет Нагрузки' } : { status: 'known', value: 1 },
            value: { status: 'referee', note: 'Цена магического меча книгой не задана' },
            relation: opts.family
                ? { status: 'known', text: 'Семейный меч признаёт наследника', roll: null }
                : { status: 'not-generated', note: 'Отношение меча к носителю определяется отдельным броском при первой попытке завладения' },
            properties: { known: ['Б', 'Интеллект', 'металл', 'дар', 'принадлежность', 'запрет', 'Воля'], unknown: ['имя', 'прежний владелец', 'цель', 'история'] },
            source: 'Приложение III. Мечи'
        };
    }

    function swordClaim(sword, rng) {
        var roll = rng.d6('к6 отношения меча к носителю');
        var text;
        if (roll === 1) text = 'Меч невозможно сдвинуть; коснувшийся делает спасбросок 9+, при провале погибает.';
        else if (roll <= 3) text = 'Доступна только Б; в начале каждого боя на 1 (к6) меч отказывается наносить удары, даёт −1 к БЗ и остаётся в руке до конца схватки.';
        else if (roll <= 5) text = 'Все свойства доступны; через 2к6 месяцев призрак прежнего владельца забирает меч.';
        else text = 'Меч признаёт носителя как наследника.';
        return { sword: sword.name, roll: roll, relation: text, source: 'Приложение III. Мечи. Отношение меча' };
    }

    var ARMOR_ITEMS = [
        { id: 'shield', name: 'Щит', modifier: -2, load: 1 },
        { id: 'hauberk', name: 'Кольчужный хауберк', modifier: -1, load: 2 },
        { id: 'fullChain', name: 'Полный кольчужный доспех', modifier: 0, load: 3 },
        { id: 'reinforced', name: 'Усиленный кольчужный доспех', modifier: 1, load: 4 }
    ];

    function armorMagicBonus(value) {
        if (value <= 7) return 0;
        if (value <= 9) return 1;
        if (value <= 11) return 2;
        return 3;
    }

    function rollArmorShield(rng) {
        var itemRoll = rng.d6('к6 вида доспеха или щита');
        var item = itemRoll <= 2 ? ARMOR_ITEMS[0] : (itemRoll <= 4 ? ARMOR_ITEMS[1] : (itemRoll === 5 ? ARMOR_ITEMS[2] : ARMOR_ITEMS[3]));
        var raw = rng.d2d6('2к6 магической прибавки доспеха');
        var adjusted = raw + item.modifier;
        var m = armorMagicBonus(adjusted);
        return {
            kind: 'armor',
            name: item.name,
            itemRoll: itemRoll,
            itemModifier: item.modifier,
            rawRoll: raw,
            adjustedRoll: adjusted,
            m: m,
            enchanted: true,
            load: { status: 'known', value: item.load },
            value: { status: 'referee', note: 'Цена магического доспеха книгой не задана' },
            note: m === 0 ? 'М = 0 не означает отсутствие зачарования: предмет защищает от особого пробития' : null,
            properties: { known: ['вид', 'М', 'зачарование', 'нагрузка'], unknown: ['цена'] },
            source: 'Приложение III. Доспехи и щиты'
        };
    }

    var AMULET_TABLE = [
        ['Распятие', 'Мандрагора', 'Жёлудь', 'Пепел', 'Колокольчики', 'Кошка'],
        ['Ворон', 'Чеснок', 'Соль', 'Кровь', 'Волосы', 'Красный коралл'],
        ['Бурый коралл', 'Агат', 'Жабий камень', 'Воздух', 'Лотос', 'Топаз']
    ];

    var TALISMAN_TABLE = [
        ['Жемчужина', 'Ящерица', 'Красный', 'Зелёный', 'Петух', 'Железо'],
        ['Луна', 'Кристалл', 'Алмаз', 'Аметист', 'Синий', 'Жёлтый'],
        ['Кабан', 'Бык', 'Свинец', 'Изумруд', 'Турмалин', 'Змеевик']
    ];

    var AMULET_INFO = {
        'Распятие': { effect: '+1 к спасброскам против Чар и бедствий Тьмы; вампир или фэйри в 3 м делает спасбросок против сильных Чар.', passive: true },
        'Мандрагора': { effect: 'Позволяет применять Свет и Отпирание темницы и замка, пока корень не укрыт; каждое применение — основное действие.', passive: true },
        'Жёлудь': { effect: '+1 к БЗ и спасброскам; против молнии +3 к спасброску; позволяет БЗ без доспеха.', passive: true },
        'Пепел': { effect: 'Увеличивает Силу на 20% с округлением вверх, позволяя превышать естественный предел.', passive: true },
        'Колокольчики': { effect: '+1 к спасброскам против Чар и +2 к БЗ против физических атак существ, владеющих магией.', passive: true },
        'Кошка': { effect: 'Предсказывает местную погоду на сутки; носитель распознаёт начало Чар, изменяющих погоду.', passive: true },
        'Ворон': { effect: 'Увеличивает Ум на 20% с округлением вверх; указывает направление к искомому предмету.', passive: true },
        'Чеснок': { effect: 'Рассеивает направленные на носителя враждебные Чары встречным броском 2к6; чудовище при первом нападении делает спасбросок.', passive: true },
        'Соль': { effect: 'Джинн, ифрит или гуль, впервые приблизившийся на 3 м, делает спасбросок против сильных Чар.', passive: true },
        'Кровь': { effect: 'Определяет животное к6; носитель перенимает его способности в пределах человеческого тела.', passive: true },
        'Волосы': { effect: 'Отдельный запас Напряжения, равный 20% личного Предела с округлением вверх.', passive: true },
        'Красный коралл': { effect: 'Отгоняет существ Тьмы в радиусе 6 м; спасбросок 7+ каждый раунд/минуту.', passive: true },
        'Бурый коралл': { effect: 'Отгоняет существ Света по правилам Красного коралла; при проверке встречи к6 на 1 — след Тьмы.', passive: true },
        'Агат': { effect: 'Полная невосприимчивость к ядам; +2 к спасброскам против Дождя, Ветра и Молнии; обезвреживает яд водой за две минуты.', passive: true },
        'Жабий камень': { effect: '+1 к спасброскам против Чар; невосприимчивость к проклятиям и Порче.', passive: true },
        'Воздух': { effect: '+1 к спасброскам против Чар; невосприимчивость к похищению души; раз в семь дней перелёт 90 м/мин.', passive: true },
        'Лотос': { effect: 'Увеличивает стоимость немагических сокровищ и прибыль от торговли на 10%; бессмертие от старости и болезней; отдельный запас Напряжения.', passive: true },
        'Топаз': { effect: 'Невосприимчивость к страху; понимает и говорит с животными; повелевает одним животным; исцеляет Безумие.', passive: true }
    };

    var TALISMAN_INFO = {
        'Жемчужина': { effect: 'Транс на 10 раундов; отдельный запас Напряжения 10% личного Предела.', active: true },
        'Ящерица': { effect: 'Поражает жаром одно существо в 30 м; спасбросок 8+, при провале смерть; водные гибнут без спасброска.', active: true },
        'Красный': { effect: 'Конус силы 15 м; провал — смерть, частичная защита — ранение и потеря действия, полная — отбрасывание на 15 м.', active: true },
        'Зелёный': { effect: 'Область покоя 15 м на 12 раундов; спасбросок 8+; провалившие прекращают бой.', active: true },
        'Петух': { effect: 'Рассеивает постоянные Чары Тьмы встречным броском; поражает василиска в 45 м по особой таблице защиты.', active: true },
        'Железо': { effect: 'Поражает уязвимых к железу в полукруге 12 м по особой таблице защиты.', active: true },
        'Луна': { effect: 'Подчиняет водных существ в 30 м; спасбросок 8+; или уменьшает стоимость одной формулы вдвое.', active: true },
        'Кристалл': { effect: 'Действует как Знание будущего.', active: true },
        'Алмаз': { effect: 'Применяет Яд касанием; или защищает от Безумия и обмана восприятия до конца схватки.', active: true },
        'Аметист': { effect: '+2 к реакции собеседника; на 12+ одна просьба действует как Красноречие со спасброском 6+.', active: true },
        'Синий': { effect: 'Насылает Безумие на одну цель в пределах слышимости; спасбросок 9+; носителя нельзя застать врасплох.', active: true },
        'Жёлтый': { effect: 'До конца схватки повышает Черты ниже 12 до 12; отдельный запас Напряжения; или Ненависть со спасброском 7+.', active: true },
        'Кабан': { effect: 'Насылает смерть на существо в 3 м; спасбросок 8+; или Разрушение по обычным правилам.', active: true },
        'Бык': { effect: 'Удваивает Силу на три раунда; +1 к спасброскам против магических бурь, Дождя, Ветра и Молнии.', active: true },
        'Свинец': { effect: 'Насылает смерть на существо в 9 м; спасбросок 8+; магические существа невосприимчивы.', active: true },
        'Изумруд': { effect: 'Одно из трёх: Языки, Прибыль +20% (до 10 000 серебряных за 365 дней) или Разум ×2 на три раунда.', active: true },
        'Турмалин': { effect: 'На три раунда поглощает весь свет в радиусе 30 м; остальные действуют по правилам Слепоты.', active: true },
        'Змеевик': { effect: 'Защищает от духов Некромантии; насылает гниение (спасбросок 8+, одно ранение в сутки).', active: true }
    };

    function amuletByCell(row, col) {
        return AMULET_TABLE[row - 1][col - 1];
    }

    function talismanByCell(row, col) {
        return TALISMAN_TABLE[row - 1][col - 1];
    }

    function rollAmulet(rng) {
        var row = rng.d3('к3 строки амулета');
        var col = rng.d6('к6 столбца амулета');
        var name = amuletByCell(row, col);
        var substitution = null;
        if (name === 'Лотос' || name === 'Топаз') {
            var sub = rng.d6('к6 замены Лотоса или Топаза');
            substitution = { roll: sub, original: name };
            if (sub !== 1) name = name === 'Лотос' ? 'Распятие' : 'Чеснок';
        }
        var info = AMULET_INFO[name];
        return {
            kind: 'amulet',
            name: name,
            rowRoll: row,
            colRoll: col,
            substitution: substitution,
            effect: info.effect,
            passive: info.passive,
            activation: 'worn',
            load: { status: 'referee', note: 'Нагрузка амулета книгой не задана; предмет носится' },
            value: { status: 'referee' },
            properties: { known: ['название', 'свойство'], unknown: ['цена', 'нагрузка'] },
            source: 'Приложение III. Амулеты'
        };
    }

    function rollTalisman(rng) {
        var row = rng.d3('к3 строки талисмана');
        var col = rng.d6('к6 столбца талисмана');
        var name = talismanByCell(row, col);
        var info = TALISMAN_INFO[name];
        return {
            kind: 'talisman',
            name: name,
            rowRoll: row,
            colRoll: col,
            effect: info.effect,
            active: info.active,
            activation: 'awakening',
            load: { status: 'referee', note: 'Нагрузка талисмана книгой не задана; предмет носится' },
            value: { status: 'referee' },
            properties: { known: ['название', 'свойство'], unknown: ['цена', 'нагрузка'] },
            source: 'Приложение III. Талисманы'
        };
    }

    var ARTIFACT_FORMS = [
        [['Жезл', 'Скипетр'], ['Камень-сердце'], ['Топор', 'Молот'], ['Свиток'], ['Меч'], ['Рог']],
        [['Плащ'], ['Вода', 'Вино'], ['Доспех', 'Шлем'], ['Свиток'], ['Меч'], ['Сапоги']],
        [['Ковёр'], ['Алмаз', 'Изумруд'], ['Лук', 'Стрела'], ['Свиток'], ['Меч'], ['Рукавицы']],
        [['Котёл'], ['Рубин'], ['Кинжал'], ['Фолиант'], ['Меч'], ['Кольцо']],
        [['Кубок'], ['Корона'], ['Копьё', 'Трезубец'], ['Каменная скрижаль'], ['Меч с самоцветами'], ['Цветок']],
        [['Рог'], ['Растение'], ['Щит', 'Меч'], ['Книга', 'Травление на металле'], ['Меч'], ['Книга']]
    ];

    var ARTIFACT_LIST = [
        ['01', '02', '03', '04', '05', '06'],
        ['07', '08', '09', '10', '11', '12'],
        ['13', '14', '15', '16', '17', '18'],
        ['19', '20', '21', '22', '23', '24'],
        ['01', '03', '04', '05', '07', '07'],
        ['08', '09', '10', '13', '17', '20']
    ];

    var ARTIFACT_INFO = {
        '01': { name: 'Доспех святого', form: 'Доспех', unique: false, effects: ['Носит только приверженец Света', 'Обычное оружие не пробивает доспех', '+1 к БЗ против зачарованного оружия', '+1 к спасброскам против Чар Тьмы и нейтральных сил', 'Коснувшийся ненадетого доспеха приверженец другой стороны делает спасбросок 8+; при провале погибает, при успехе отдёргивает руку'] },
        '02': { name: 'Меч Крови', form: 'Меч', unique: true, effects: ['Уникальный клинок Тьмы с собственной целью', 'Заклинатели распознают и отказываются брать', 'Подчиняет носителя без спасброска', 'В бою за цель — Гнев и месть, иначе — Безумная ярость; сопротивляться нельзя', '+1 к спасброскам против другой магии'] },
        '03': { name: 'Лук Локсли', form: 'Лук', unique: false, effects: ['Зачарованный длинный лук', 'Особое пробитие', 'Дальность +50%', 'Ранения ×1,5'] },
        '04': { name: 'Топор «Истребитель»', form: 'Топор', unique: false, effects: ['Особое пробитие', 'Удваивает ранения'] },
        '05': { name: 'Кинжал «Обманщик»', form: 'Кинжал', unique: false, effects: ['До первого выпада выглядит безобидным', '+2 к БА при первой атаке, +1 при последующих', 'Заклинатель распознаёт обман'] },
        '06': { name: 'Копьё Тритона', form: 'Трезубец', unique: true, effects: ['Уникальный трезубец', 'Удваивает ранения', 'Яд со спасброском 8+', 'В море повелевает гиппокампом; водные не нападают на судно'] },
        '07': { name: 'Эльфийская стрела', form: 'Стрела', unique: false, effects: ['Автоматически попадает в пределах дальности', 'Особое пробитие', 'к3 ранения; при БА 10+ — 2к6', 'Рассыпается после выстрела'] },
        '08': { name: 'Эльфийский плащ', form: 'Плащ', unique: false, effects: ['Невидимость пять минут раз в сутки', 'Снятие и смена носителя не восстанавливают свойство', 'Между применениями разных плащей должна пройти хотя бы минута видимости'] },
        '09': { name: 'Эльфийский лук', form: 'Лук', unique: false, effects: ['Составной лук для пешего и конного боя', 'Дальность +25%', 'Ранения ×1,5', 'Эльфы +1 к БА'] },
        '10': { name: 'Вода жизни', form: 'Вода', unique: false, effects: ['Одна доза исцеляет к3 ранения', 'Повтор раньше семи суток действует как Яд со спасброском 8+', 'Семидневный срок отсчитывается заново после каждой дозы'] },
        '11': { name: 'Рог Неуязвимости', form: 'Рог', unique: false, effects: ['Дварф: Руна Неуязвимости на союзных дварфов в 18 м', 'Человек: +1 к БЗ союзникам в 6 м до конца схватки', 'Вернувшего рог в дварфскую твердыню встречают как благодетеля'] },
        '12': { name: 'Рог Паралича', form: 'Рог', unique: false, effects: ['Существа кроме дварфов в 18 м: спасбросок 7+; Заклинатели +1', 'Провал — паралич 2к6 раундов, успех — оглушение на раунд'] },
        '13': { name: 'Молот Мощи', form: 'Молот', unique: false, effects: ['+1 к БА', 'В руке действует Руна Мощи'] },
        '14': { name: 'Молот Возвращения', form: 'Молот', unique: false, effects: ['+1 к БА в ближнем бою и при метании', 'Дварф — 27 м, иной — 18 м', 'С 6 м удваивает ранения; возвращается в руку в фазе магии следующего раунда'] },
        '15': { name: 'Топор Прозрения', form: 'Топор', unique: false, effects: ['В руке действует Руна Прозрения', 'После десяти схваток за семь суток на 1 (к6) ранит владельца', 'Смена владельца не обнуляет счётчик'] },
        '16': { name: 'Топор Ярости', form: 'Топор', unique: false, effects: ['Пробуждается при первой ненависти к виду', 'При встречах с этим видом — Руна Кровавого зрения', 'Смерть от изнеможения на 2–3 (2к6)'] },
        '17': { name: 'Ковёр-самолёт', form: 'Ковёр', unique: false, effects: ['3×2 м, до четырёх существ и 100 Нагрузки', 'Каждый пассажир занимает 10 предметов без снаряжения', 'Полёт 32 км/ч до 100 м', 'Летит прямо к названному месту', 'При перегрузке аварийная посадка'] },
        '18': { name: 'Котёл жизни', form: 'Котёл', unique: true, load: { status: 'known', value: 80 }, value: { status: 'known', valueBronze: 10000000, note: 'Драгоценные части: 100 000 серебряных' }, effects: ['Воскрешает помещённых людей после ночного обряда и 15 Напряжения', 'Драгоценные части стоят 100 000 серебряных и занимают 80 Нагрузки', 'Разборка лишает силы: спасбросок 8+; при провале — камень, при успехе — проклятие −1 к БЗ; воскрешённых котлом забирает без спасброска'] },
        '19': { name: 'Кубок величия', form: 'Кубок', unique: false, copies: 2, effects: ['Два экземпляра', 'Владелец — первый выпивший вино', 'Удвоенное жалованье и урожай, +2 к реакции, рост положения', 'Без кубка старение и гибель на шестой день'] },
        '20': { name: 'Вино жизни', form: 'Вино', unique: false, effects: ['За неделю исцеляет все ранения и увечья', 'Неделя комы; спасбросок 7+ с поправкой Здоровья', 'При провале ещё к3 недели, затем повтор; успех — потеря по 1 Силы и Здоровья, минимум до 2'] },
        '21': { name: 'Шлем огня', form: 'Шлем', unique: false, effects: ['Защищает от любого огня, включая магическое пламя, огонь духов и дыхание вирмов'] },
        '22': { name: 'Жезл Света', form: 'Жезл', unique: true, effects: ['Уникальный артефакт Света', 'Отдельный запас Напряжения равен личному Пределу', 'За 1 Напряжение — Свет диаметром 90 м', 'Существа Тьмы −1 к спасброскам против Чар владельца', 'Носителю без колдовства +2 к спасброскам против магии, чуждой Свету'] },
        '23': { name: 'Скипетр Семи', form: 'Скипетр', unique: true, effects: ['Уникальный артефакт Тьмы', 'Действует как Жезл Света, но создаёт Тьму', 'Существа Света −1 к спасброскам', 'Носителю без колдовства +2 к спасброскам против магии, чуждой Тьме', 'Приверженец Света без колдовства при касании делает спасбросок 10+'] },
        '24': { name: 'Камень-сердце', form: 'Камень-сердце', unique: true, effects: ['Хранит память древнего Заклинателя', 'Принадлежность духа к3: Свет, нейтралитет, Тьма', 'Для не-Заклинателя — спасбросок против яда', 'Для Заклинателя — дуэль, обучение или сокращение исследования'] }
    };

    function rollArtifactForm(rng) {
        var col = rng.d6('к6 столбца формы реликвии');
        var row = rng.d6('к6 строки формы реликвии');
        var cell = ARTIFACT_FORMS[row - 1][col - 1];
        var form = cell[0];
        var choiceRoll = null;
        if (cell.length > 1) {
            choiceRoll = rng.d6('к6 выбора формы');
            form = choiceRoll <= 3 ? cell[0] : cell[1];
        }
        return { col: col, row: row, options: cell.slice(), form: form, choiceRoll: choiceRoll };
    }

    function rollArtifactList(rng) {
        var col = rng.d6('к6 столбца перечня реликвий');
        var row = rng.d6('к6 строки перечня реликвий');
        var id = ARTIFACT_LIST[row - 1][col - 1];
        return { col: col, row: row, id: id, info: ARTIFACT_INFO[id] };
    }

    function artifactStateEntry(state, id) {
        if (!state) return null;
        return state[id] || null;
    }

    function rollArtifact(opts, rng) {
        opts = opts || {};
        var entry = opts.id ? { id: opts.id, info: ARTIFACT_INFO[opts.id] } : rollArtifactList(rng);
        if (!entry.info) throw new Error('Неизвестная реликвия: ' + entry.id);
        var info = entry.info;
        var state = artifactStateEntry(rng?.availability || opts.state, entry.id);
        var maxCopies = info.copies || (info.unique ? 1 : Infinity);
        var used = 0;
        if (state) {
            if (isWholeNumber(state.copies) && state.copies > 0) used = state.copies;
            else if (state.status && state.status !== 'available') used = maxCopies;
        }
        if (used >= maxCopies) {
            var traceResult = {
                kind: 'artifact',
                status: 'unavailable',
                id: entry.id,
                name: info.name,
                unique: Boolean(info.unique),
                copies: maxCopies,
                form: opts.form || info.form || null,
                trace: state && state.trace ? state.trace : 'След истории реликвии; новый экземпляр не создаётся',
                source: 'Приложение III. Артефакты кампании'
            };
            return traceResult;
        }
        var formRoll = null;
        var form = opts.form || info.form;
        if (!form) {
            formRoll = rollArtifactForm(rng);
            form = formRoll.form;
        }
        var result = {
            kind: 'artifact',
            status: 'present',
            id: entry.id,
            name: info.name,
            unique: Boolean(info.unique),
            copies: maxCopies,
            form: form,
            formRoll: formRoll,
            effects: info.effects.slice(),
            load: info.load || { status: 'referee', note: 'Нагрузка реликвии книгой не задана' },
            value: info.value || { status: 'referee', note: 'Цена реликвии книгой не задана' },
            history: opts.history || { status: 'referee' },
            properties: { known: ['название', 'форма', 'свойства'], unknown: ['история', 'цена', 'нагрузка'] },
            state: state ? state.status || 'available' : 'not-provided',
            source: 'Приложение III. Артефакты кампании'
        };
        return result;
    }

    function rollStatueEffect(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var face = opts.roll !== undefined ? opts.roll : rng.d6('к6 воздействия статуи');
        assertFace(face, 6);
        var stunRounds = face <= 2 ? rng.d3('к3 оглушения статуи') : null;
        var wound = face === 3 || face === 4;
        var paralysisRounds = face === 4 ? rng.d3('к3 паралича статуи') : null;
        var lines = [];
        if (face <= 4) {
            lines.push(stunRounds ? 'Оглушение на ' + stunRounds + ' раунда.' : 'Оглушение.');
            if (wound) lines.push('Одно ранение.');
            if (paralysisRounds !== null) lines.push('Паралич на ' + paralysisRounds + ' раунда.');
        } else if (face === 5) {
            lines.push('Персонаж погибает.');
        } else {
            lines.push('Смена принадлежности. Заклинатель, связанный соглашением с покровителем, делает второй спасбросок по таблице защиты предметов.');
            lines.push('На остальных Персонажей этот результат не действует.');
        }
        return {
            kind: 'statue-effect',
            status: 'resolved',
            roll: face,
            stunRounds: stunRounds,
            wound: wound,
            paralysisRounds: paralysisRounds,
            death: face === 5,
            affiliationChange: face === 6,
            lines: lines,
            rng: opts.roll === undefined,
            source: 'Приложение III. Прочие сокровища. Статуя'
        };
    }

    function rollMagicFind(opts, rng) {
        opts = opts || {};
        if (rng.d2d6('Природный материал') >= 11) return naturalMaterial(rng);
        var roll = rng.d6('к6 находки магического предмета');
        var category = MAGIC_FIND_TABLE.filter(function (r) { return roll >= r.min && roll <= r.max; })[0].category;
        return generateMagicItem(category, opts, rng);
    }

    function generateMagicItem(category, opts, rng) {
        opts = opts || {};
        if (!category || category === 'pending') {
            return {
                status: 'needs-decision',
                category: category || null,
                candidates: ['sword', 'armor', 'amulet', 'talisman', 'artifact'],
                note: 'Источник не определил категорию; Рефери выбирает категорию либо требуется авторское уточнение',
                source: 'Приложение III. Магические предметы'
            };
        }
        if (category === 'sword') return rollSword(opts, rng);
        if (category === 'armor' || category === 'shield') return rollArmorShield(rng);
        if (category === 'amulet') return rollAmulet(rng);
        if (category === 'talisman') return rollTalisman(rng);
        if (category === 'artifact') return rollArtifact(opts, rng);
        throw new Error('Неизвестная категория магического предмета: ' + category);
    }

    function rollCache(opts, rng) {
        opts = opts || {};
        var depth = opts.depth || 0;
        var col = rng.d6('к6 столбца тайника');
        var row = rng.d6('к6 строки тайника');
        var cell = cacheCell(col, row);
        var out = {
            type: 'cache',
            depth: depth,
            col: col,
            row: row,
            cell: cell.text,
            parsed: cell.parsed,
            coins: cell.coins,
            coinTotal: cell.coins.bronze + cell.coins.silver + cell.coins.gold,
            gems: null,
            thing: null,
            magic: null,
            children: [],
            status: 'resolved',
            source: 'Приложение III. Что лежит в логове'
        };
        if (cell.parsed.gems) {
            var gemCount = rng.d2d6('2к6 самоцветов тайника');
            out.gems = rollGems(gemCount, rng);
        }
        if (cell.parsed.thing) out.thing = rollThing(rng);
        if (cell.parsed.magic) out.magic = rollMagicFind(opts, rng);
        if (cell.parsed.extra) {
            if (depth > 0) {
                out.status = 'looted';
                out.note = 'Повторное «Ещё» во вложенном тайнике означает разграбленный тайник';
                return out;
            }
            for (var i = 0; i < cell.parsed.extra; i++) {
                out.children.push(rollCache({ depth: depth + 1, state: opts.state }, rng));
            }
        }
        out.load = cacheTotals(out).load;
        return out;
    }

    function itemValueBronze(item) {
        if (!item) return null;
        if (item.kind === 'gems' && item.items) return item.items.reduce(function (s,g) { return s + (g.valueBronze || 0); },0);
        if (typeof item.valueBronze === 'number') return item.valueBronze;
        if (typeof item.valueSilver === 'number') return silverToBronze(item.valueSilver);
        if (item.value && typeof item.value.valueBronze === 'number') return item.value.valueBronze;
        if (item.value && typeof item.value.valueSilver === 'number') return silverToBronze(item.value.valueSilver);
        return null;
    }

    // Монеты одного носильщика округляются вместе независимо от тайника и металла.
    function cacheTotals(cache, includeChildren=true) {
        const totals = {coins:0,gems:0,valueBronze:0,load:0,unknownValue:false,unknownLoad:false};
        function collect(c) {
            totals.coins += c.coinTotal;
            totals.valueBronze += coinValue(c.coins);
            totals.gems += c.gems?.count || 0;
            for (const item of [c.gems,c.thing,c.magic].filter(Boolean)) {
                const value = itemValueBronze(item);
                if (value === null) totals.unknownValue = true;
                else totals.valueBronze += value;
                if (item === c.gems) continue;
                if (item.loadKnown !== true && !['known','half'].includes(item.load?.status)) totals.unknownLoad = true;
                else totals.load += itemLoadValue(item);
            }
            if (includeChildren) c.children.forEach(collect);
        }
        collect(cache);
        totals.load += coinLoad(totals.coins)+gemLoad(totals.gems);
        return totals;
    }

    // ---------- hoard generator (II.3a) ----------

    var INTEREST_INFO = {
        food: { id: 'food', name: 'Яства', add: { gems: 2, other: 4 } },
        learning: { id: 'learning', name: 'Учёность', add: { books: 2, other: 1 } },
        war: { id: 'war', name: 'Война и оружие', add: { magic: 1, other: 1 } },
        magic: { id: 'magic', name: 'Магия', add: { magic: 2, gems: 1, jewelry: 2, books: 2 } },
        history: { id: 'history', name: 'История', add: { jewelry: 1, books: 1, other: 1 } },
        crafts: { id: 'crafts', name: 'Ремёсла', add: { magic: 1, gems: 1, jewelry: 3, other: 2 } },
        living: { id: 'living', name: 'Живые существа', add: { other: 3 } },
        love: { id: 'love', name: 'Любовь', add: { silver: 1000, bronze: 2000, gems: 2, other: 1 } }
    };

    var INTEREST_BY_SUM = {
        3: 'food', 4: 'learning', 5: 'war', 6: 'magic', 7: 'history',
        8: 'magic', 9: 'crafts', 10: 'living', 11: 'love'
    };

    function rollOneInterest(rng, seen) {
        var guard = 0;
        while (guard++ < 100) {
            var sum = rng.d2d6('2к6 интереса вирма');
            if (sum === 2 || sum === 12) continue;
            var id = INTEREST_BY_SUM[sum];
            if (!id) continue;
            if (seen && seen.indexOf(id) >= 0) continue;
            return id;
        }
        throw new Error('Не удалось получить различный интерес');
    }

    function rollInterests(rng) {
        var first = rng.d2d6('2к6 интереса вирма');
        if (INTEREST_BY_SUM[first]) return [INTEREST_BY_SUM[first]];
        var count = first === 2 ? 2 : 3;
        var out = [];
        for (var i = 0; i < count; i++) out.push(rollOneInterest(rng, out));
        return out;
    }

    function dragonHoardBase(maximum, rng) {
        var counts = {};
        var rolls = [];
        if (maximum) {
            counts = { silver: 6000, bronze: 10000, magic: 1, gems: 3, jewelry: 6, books: 1, other: 10 };
        } else {
            var s = rng.d6('к6 тысяч серебряных монет');
            var b = rng.uniform1to10('1–10 тысяч бронзовых монет');
            var m = rng.d6('к6 магического предмета в кладе');
            var g = rng.d3('к3 самоцветов в кладе');
            var j = rng.d6('к6 украшений в кладе');
            var bk = rng.d6('к6 книги в кладе');
            var o = rng.uniform1to10('1–10 прочих сокровищ');
            counts = {
                silver: s * 1000,
                bronze: b * 1000,
                magic: m >= 5 ? 1 : 0,
                gems: g,
                jewelry: j,
                books: bk >= 4 ? 1 : 0,
                other: o
            };
            rolls = [s, b, m, g, j, bk, o];
        }
        return { counts: counts, rolls: rolls };
    }

    function addInterests(counts, interests) {
        var out = Object.assign({}, counts);
        (interests || []).forEach(function (id) {
            var info = INTEREST_INFO[id];
            if (!info) throw new Error('Неизвестный интерес: ' + id);
            Object.keys(info.add).forEach(function (key) {
                out[key] = (out[key] || 0) + info.add[key];
            });
        });
        return out;
    }

    function generateHoard(opts, rng) {
        opts = opts || {};
        var ageStep = opts.ageStep === undefined ? 1 : opts.ageStep;
        if (!isWholeNumber(ageStep) || ageStep < 1) throw new Error('Возрастная ступень должна быть целым положительным числом');
        var countMultiplier = opts.countMultiplier === undefined ? 1 : opts.countMultiplier;
        if (!isWholeNumber(countMultiplier) || countMultiplier < 1) throw new Error('Множитель количества должен быть целым положительным числом');
        var base = dragonHoardBase(Boolean(opts.maximum), rng);
        var withInterests = addInterests(base.counts, opts.interests || []);
        var counts = {};
        Object.keys(withInterests).forEach(function (key) {
            counts[key] = withInterests[key] * ageStep * countMultiplier;
        });
        var hoard = {
            type: 'hoard',
            profile: opts.profile || 'dragon',
            ageStep: ageStep,
            maximum: Boolean(opts.maximum),
            interests: (opts.interests || []).slice(),
            baseCounts: base.counts,
            baseRolls: base.rolls,
            countMultiplier: countMultiplier,
            counts: counts,
            coins: { bronze: counts.bronze || 0, silver: counts.silver || 0, gold: 0 },
            slots: {
                magic: counts.magic || 0,
                gems: counts.gems || 0,
                jewelry: counts.jewelry || 0,
                books: counts.books || 0,
                other: counts.other || 0
            },
            items: { magic: [], gems: [], jewelry: [], books: [], other: [] },
            state: opts.state || null,
            source: 'Приложение III; Дракон (Вирм). Клад',
            notes: [
                'Количество каждой категории умножено на возрастную ступень после прибавок за интересы.',
                'Конкретные предметы раскрываются отдельно; уже определённые свойства сохраняются.'
            ]
        };
        if (opts.maximum) {
            hoard.notes.push('Максимальный состав использует максимумы количества, но не максимизирует стоимость каждого предмета: книга не даёт однозначного разрешения, вопрос автору.');
        }
        return hoard;
    }

    function naturalMaterial(rng) {
        const types = [
            ['Белена','Белена','Лунная трава','Лунная трава','Корень кадиши','Корень кадиши','Рябина','Рябина','Портулак','Лунная роза','Лунная роза'],
            ['Волчья шкура','Волчья шкура','Сердце чибиса','Лисья шкура','Пух птенца рух','Шкура беитира','Лисья шкура','Яд гигантского паука','Сердце чибиса','Яд гигантского паука','Беитириус'],
            ['Лазурит','Лазурит','Лазурит','Бирюза','Бирюза','Бирюза','Бирюза','Белый кремень','Белый кремень','Белый кремень','Белый кремень']
        ];
        const column = rng.d3('Категория материала');
        const name = types[column-1][rng.d2d6('Вид материала')-2];
        const quantity = name === 'Лунная роза' ? '1 цветок' :
            column === 1 || name === 'Яд гигантского паука' ? rng.d2d6('Количество доз') + ' доз' :
            column === 3 || name === 'Беитириус' ? '1 экземпляр' : 'По виду и размеру существа';
        const intrinsic = ['Белена','Пух птенца рух','Лунная роза'].includes(name);
        return {kind:'material', name, quantity, awakened:intrinsic ? null : rng.d6('Пробуждение') === 6,
            valueBronze:null, loadKnown:false};
    }

    function bookItem(rng) {
        const titles = ['Магический журнал','Философский трактат','Правовой трактат','Обычаи и культура народа',
            'Общая история','Обычный текст','Художественная литература','Частная история','Путевой журнал','Биография или автобиография'];
        const prices = [150,200,20,50,10,3,10,30,60,30];
        const book = {kind:'book', name:'Книга', load:1, loadKnown:true};
        let sum = rng.d2d6('Содержание книги');
        let factor = 1;
        if (sum === 12) {
            const quality = rng.d6('Книга исключительного качества');
            if (quality >= 4) {
                book.content = ['Малая книга Чар','Большая книга Чар','Магический том'][quality-4];
                book.valueBronze = [5,15,50][quality-4] * 10000;
                if (quality !== 6) book.formulas = quality === 4 ? rng.d3('Число формул') : rng.d6('Число формул');
                return book;
            }
            do { sum = rng.d2d6('Содержание в драгоценном переплёте'); } while (sum === 12);
            factor = rng.d6('Цена переплёта')+1;
            book.binding = true;
        }
        book.content = titles[sum-2];
        book.valueBronze = prices[sum-2]*100*factor;
        return book;
    }

    function indicatedTreasure(rng) {
        const gold = [10,20,40,80,160,320,500,750,1000,1500,null][rng.d2d6('Стоимость указанных сокровищ')-2];
        return gold === null ? 'Верхний предел не установлен' : gold + ' золотых';
    }

    function mapItem(rng) {
        const map = {kind:'map', name:'Карта', loadKnown:false, valueBronze:null};
        if (rng.d6('Вид карты') === 1) {
            const index = Math.min(7,rng.d2d6('Географическая карта')-2);
            map.content = ['Метафизический мир','Иномирье','Мир','Континент','Государство','Область','Провинция','Поселение'][index];
            map.valueBronze = [600000,100000,20000,3000,300,700,70,30][index];
        } else {
            map.content = 'Карта сокровищ';
            map.indicated = indicatedTreasure(rng);
        }
        return map;
    }

    function documentItem(rng) {
        const doc = {kind:'document', name:'Документ', loadKnown:false};
        let sum = rng.d2d6('Содержание документа');
        while (sum === 2) {
            doc.encrypted = true;
            sum = rng.d2d6('Содержание зашифрованного документа');
        }
        doc.content = ['Ценный указ или грамота','Медицинский рецепт','Старое письмо','Опись имущества','Обычное письмо',
            'Старый указ или грамота','Ремесленный или алхимический рецепт','Ценное письмо','Магический рецепт','Местонахождение сокровищ'][sum-3];
        doc.valueBronze = [10000,7000,null,30,null,300,3000,1000,30000,null][sum-3];
        if (sum === 5 && rng.d2d6('Историческая ценность') >= 9) doc.content += ' исторической ценности';
        if (sum === 12) doc.indicated = indicatedTreasure(rng);
        return doc;
    }

    function verifyInformation(item, rng) {
        if (item.reliability) return item.reliability;
        const roll = rng.d2d6('Достоверность сведений');
        return item.reliability = roll === 2 ? 'Намеренно ложные' : roll <= 4 ? 'Существенные ошибки' :
            roll <= 6 ? 'Устаревшие или неполные' : roll <= 11 ? 'Достоверные' : 'Достоверные и исключительно подробные';
    }

    function expandHoardItem(hoard, category, index, rng) {
        if (!hoard || !hoard.items || !hoard.items[category]) throw new Error('Неизвестная категория клада: ' + category);
        var count = hoard.slots[category] || 0;
        if (!isWholeNumber(index) || index < 0 || index >= count) throw new Error('Индекс предмета вне клада: ' + index);
        if (hoard.items[category][index]) return hoard.items[category][index];
        var item;
        if (category === 'gems') item = rollGem(rng);
        else if (category === 'jewelry') item = rollJewelry(rng);
        else if (category === 'other') item = rollThing(rng);
        else if (category === 'magic') item = rollMagicFind({ state: hoard.state }, rng);
        else if (category === 'books') item = bookItem(rng);
        else throw new Error('Неизвестная категория клада: ' + category);
        if (item.value?.status === 'known') item.valueBronze = item.value.valueBronze;
        hoard.items[category][index] = item;
        return item;
    }

    function hoardTotalSlots(hoard) {
        return Object.keys(hoard.slots).reduce(function (s, k) { return s + hoard.slots[k]; }, 0);
    }

    function expandHoard(hoard, rng, opts) {
        opts = opts || {};
        var total = hoardTotalSlots(hoard);
        var limit = opts.limit === undefined ? 200 : opts.limit;
        if (!opts.force && total > limit) {
            return {
                status: 'needs-selective-expansion',
                total: total,
                limit: limit,
                note: 'Большой клад раскрывается по категориям/индексам, чтобы не запускать огромные циклы бросков',
                hoard: hoard
            };
        }
        Object.keys(hoard.slots).forEach(function (category) {
            for (var i = 0; i < hoard.slots[category]; i++) expandHoardItem(hoard, category, i, rng);
        });
        hoard.status = 'expanded';
        return hoard;
    }

    function itemValueKnown(item) {
        return item && item.valueBronze !== null && item.valueBronze !== undefined && isWholeNumber(item.valueBronze);
    }

    function itemLoadKnown(item) {
        if (!item) return false;
        if (item.loadKnown === true) return true;
        if (item.load && (item.load.status === 'known' || item.load.status === 'half')) return true;
        return false;
    }

    function itemLoadValue(item) {
        if (!item) return 0;
        if (item.loadKnown === true) return item.load || 0;
        if (item.load && item.load.status === 'known') return item.load.value;
        if (item.load && item.load.status === 'half') return item.load.value;
        return 0;
    }

    function hoardTotals(hoard, opts) {
        opts = opts || {};
        var coinCount = (hoard.coins.bronze || 0) + (hoard.coins.silver || 0) + (hoard.coins.gold || 0);
        var coinValue = (hoard.coins.bronze || 0) * 1 + (hoard.coins.silver || 0) * 100 + (hoard.coins.gold || 0) * 10000;
        var load = coinLoad(coinCount) + gemLoad(hoard.slots.gems || 0);
        var value = coinValue;
        var unknownValue = 0;
        var unknownLoad = 0;
        var sale = 0;
        var saleUnknown = 0;
        ['gems', 'jewelry', 'books', 'other', 'magic'].forEach(function (category) {
            var count = hoard.slots[category] || 0;
            var list = hoard.items[category] || [];
            for (var i = 0; i < count; i++) {
                var item = list[i];
                if (!item) {
                    unknownValue++;
                    saleUnknown++;
                    if (category !== 'gems') unknownLoad++;
                    continue;
                }
                if (itemValueKnown(item)) {
                    value += item.valueBronze;
                    if (opts.buyer) sale += saleValue(item.valueBronze, opts.buyer);
                } else {
                    unknownValue++;
                    saleUnknown++;
                }
                if (category !== 'gems') {
                    if (itemLoadKnown(item)) load += itemLoadValue(item);
                    else unknownLoad++;
                }
            }
        });
        return {
            coinCount: coinCount,
            coinValueBronze: coinValue,
            coinLoad: coinLoad(coinCount),
            gemLoad: gemLoad(hoard.slots.gems || 0),
            load: load,
            unknownLoadItems: unknownLoad,
            ordinaryValueBronze: value,
            unknownValueItems: unknownValue,
            saleValueBronze: opts.buyer && saleUnknown === 0 ? sale : null,
            saleUnknownItems: saleUnknown,
            expandedSlots: Object.keys(hoard.items).reduce(function (s, k) { return s + hoard.items[k].length; }, 0),
            totalSlots: hoardTotalSlots(hoard),
            note: 'Оценочная стоимость имущества не является наличными деньгами'
        };
    }

    function dragonHoard(opts, rng) {
        opts = Object.assign({ profile: 'dragon' }, opts || {});
        return generateHoard(opts, rng);
    }

    function djinnHoard(opts, rng) {
        opts = opts || {};
        if (opts.lord) {
            return generateHoard({
                profile: 'djinn-lord',
                ageStep: 1,
                maximum: true,
                countMultiplier: 3,
                state: opts.state
            }, rng);
        }
        return generateHoard({ profile: 'djinn', ageStep: 1, state: opts.state }, rng);
    }

    function anakimHoard(opts, rng) {
        return generateHoard(Object.assign({ profile: 'anakim', ageStep: 20, interests: ['love'] }, opts || {}), rng);
    }

    function ifritHoard(opts, rng) {
        opts = opts || {};
        var multiplier = 1;
        if (opts.trapped) {
            multiplier = opts.trapMultiplier || rng.d6('к6 множителя заточения ифрита');
        }
        return generateHoard({ profile: 'ifrit', ageStep: 1, countMultiplier: multiplier, state: opts.state }, rng);
    }

    // Общий конструктор сокровищ по профилю вида (нага, ракшас): ageStep 1, состояние из opts.
    function profileHoard(opts, rng, profile) {
        return generateHoard({ profile: profile, ageStep: 1, state: (opts || {}).state }, rng);
    }

    function nagaHoard(opts, rng) {
        return profileHoard(opts, rng, 'naga');
    }

    function nagaGem(wounds) {
        if (!isWholeNumber(wounds) || wounds < 1) throw new Error('Ранения наги должны быть целым положительным числом');
        var silver = wounds * 1000;
        return {
            kind: 'gem',
            name: 'Самоцвет наги',
            valueSilver: silver,
            valueBronze: silver * 100,
            flawed: false,
            special: true,
            source: 'Приложение I. Нага'
        };
    }

    function ghoulHoard(opts, rng) {
        var h = generateHoard({ profile: 'ghoul', ageStep: 1, state: (opts || {}).state }, rng);
        var ghouls = (opts && opts.ghouls) || 1;
        var extra = 0;
        for (var i = 0; i < ghouls; i++) extra += rng.d6('к6 бронзовых монет гуля');
        h.coins.bronze += extra;
        h.counts.bronze += extra;
        return h;
    }

    function rakshasaHoard(opts, rng) {
        return profileHoard(opts, rng, 'rakshasa');
    }

    function attachHumanMagicItem(property, item) {
        if (!property) throw new Error('Нет человеческого имущества');
        if (!item) throw new Error('Нет магического предмета');
        var out = Object.assign({}, property);
        out.magicItems = (property.magicItems || []).slice();
        out.magicItems.push(item);
        out.coins = property.coins || { status: 'included-in-property' };
        out.note = 'Известное имущество и предметы имеют преимущество перед случайной генерацией';
        return out;
    }

    function generateMagicItemFromHuman(result, opts, rng) {
        if (!result || result.status !== 'present') return { status: 'none', reason: 'Проверка не дала магического предмета' };
        if (!result.category || result.category === 'pending') {
            return generateMagicItem('pending', opts, rng);
        }
        return generateMagicItem(result.category, opts, rng);
    }

    // <<< II.3A TREASURES <<<

    // >>> II.3B DRAGONS >>>
    // ---------- dragons (II.3b) ----------

    var DRAGON_AGES = [
        { min: 2, max: 5, id: 'young', name: 'Юный', stepMin: 1, stepMax: 9, attacks: 1 },
        { min: 6, max: 8, id: 'adult', name: 'Взрослый', stepMin: 10, stepMax: 24, attacks: 2 },
        { min: 9, max: 12, id: 'ancient', name: 'Древний', stepMin: 25, stepMax: 34, attacks: 3 }
    ];

    var DRAGON_SIZES = [
        { min: 2, max: 5, id: 'small', name: 'Малый', indicator: 10 },
        { min: 6, max: 8, id: 'ordinary', name: 'Обычный', indicator: 15 },
        { min: 9, max: 10, id: 'large', name: 'Крупный', indicator: 20 },
        { min: 11, max: 12, id: 'great', name: 'Великий', indicator: 30 }
    ];

    var DRAGON_WOUNDS = {
        young: { small: 8, ordinary: 9, large: 10, great: 12 },
        adult: { small: 9, ordinary: 10, large: 11, great: 13 },
        ancient: { small: 10, ordinary: 11, large: 12, great: 14 }
    };

    var DRAGON_SPEEDS = {
        young: { small: [27, 54], ordinary: [24, 48], large: [22.5, 45], great: [21, 42] },
        adult: { small: [21, 48], ordinary: [18, 42], large: [16.5, 39], great: [15, 36] },
        ancient: { small: [15, 42], ordinary: [12, 36], large: [10.5, 33], great: [9, 30] }
    };

    var DRAGON_HEADS = [
        'Баранья с витыми рогами', 'Верблюжья с рогами', 'Верблюжья с рогами',
        'Крокодилья без рогов', 'Крокодилья без рогов', 'Крокодилья без рогов',
        'Слоновья', 'Как у саламандры', 'Змеиная', 'Змеиная'
    ];

    var DRAGON_SCALES = [
        'Зелёная', 'Зелёная', 'Броневые пластины', 'Броневые пластины', 'Броневые пластины',
        'Красная', 'Красная', 'Золотая', 'Зелёная в броневых щитках', 'Красная в броневых щитках'
    ];

    var DRAGON_FEATURE_SETS = {
        2: ['Панцирь на брюхе', 'Передние лапы тигра'],
        3: ['Перепончатые лапы', 'Коровьи уши'],
        4: ['Передние лапы льва', 'Задние лапы орла'],
        5: ['Раздвоенный хвост', 'Длинная змеиная шея'],
        6: ['Крылья', 'Панцирь на брюхе', 'Передние лапы тигра', 'Перепончатые лапы', 'Коровьи уши'],
        7: ['Крылья', 'Перепончатые лапы', 'Коровьи уши', 'Передние лапы льва', 'Задние лапы орла'],
        8: ['Крылья', 'Панцирь на брюхе', 'Передние лапы тигра', 'Передние лапы льва', 'Задние лапы орла'],
        9: ['Крылья', 'Передние лапы льва', 'Задние лапы орла', 'Раздвоенный хвост', 'Длинная змеиная шея'],
        10: ['Крылья', 'Панцирь на брюхе', 'Передние лапы тигра', 'Раздвоенный хвост', 'Длинная змеиная шея'],
        11: ['Крылья', 'Перепончатые лапы', 'Коровьи уши', 'Раздвоенный хвост', 'Длинная змеиная шея'],
        12: ['Крылья', 'Панцирь на брюхе', 'Передние лапы тигра', 'Перепончатые лапы', 'Коровьи уши',
            'Передние лапы льва', 'Задние лапы орла', 'Раздвоенный хвост', 'Длинная змеиная шея']
    };

    var DRAGON_INT = [
        { min: 2, max: 3, value: 7 }, { min: 4, max: 5, value: 8 }, { min: 6, max: 8, value: 9 },
        { min: 9, max: 10, value: 10 }, { min: 11, max: 11, value: 11 }, { min: 12, max: 12, value: 12 }
    ];

    var DRAGON_EGO = [
        { min: 2, max: 4, mod: -6, text: 'Достаточно любого из трёх условий; согласие на 11+ (2к6)' },
        { min: 5, max: 6, mod: -3, text: 'Достаточно любого из трёх условий; согласие на 12 (2к6)' },
        { min: 7, max: 9, mod: 0, text: 'Нужна вещь, отвечающая интересам, и хотя бы одно из остальных условий; согласие на 12 (2к6)' },
        { min: 10, max: 11, mod: 3, text: 'Никогда не соглашается; на 1–3 (к6) нападает на просителей иной стороны' },
        { min: 12, max: 12, mod: 6, text: 'Никогда не соглашается; на 1–3 (к6) нападает на приблизившихся к логову на 30 м' }
    ];

    var DRAGON_GREED = [
        { min: 2, max: 3, mod: -10, text: 'Делит поровну; в крайней нужде может отдать одну вещь' },
        { min: 4, max: 5, mod: -4, text: 'Делит поровну; не терпит посягательств на свой клад' },
        { min: 6, max: 7, mod: 0, text: 'Требует десятую часть делимого клада; повторяет требование один раз' },
        { min: 8, max: 9, mod: 1, text: 'Требует пятую часть; нападает после первого отказа' },
        { min: 10, max: 10, mod: 3, text: 'Требует две пятых и забрать долю первым' },
        { min: 11, max: 11, mod: 6, text: 'Требует половину и забрать долю первым' },
        { min: 12, max: 12, mod: 12, text: 'Требует всю добычу; нападает на приблизившихся к логову на 30 м' }
    ];

    var DRAGON_TRAITS = {
        2: [{ name: 'Открытый', mod: -4 }],
        3: [{ name: 'Храбрый', mod: -1 }, { name: 'Трусливый', mod: 0 }],
        4: [{ name: 'Добрый', mod: -4 }],
        5: [{ name: 'Кровожадный', mod: 0 }, { name: 'Смертоносный', mod: 0 }],
        6: [{ name: 'Честный', mod: -2 }, { name: 'Недалёкий', mod: 0 }],
        7: [{ name: 'Любит приключения', mod: 0 }, { name: 'Изобретательный', mod: 0 }],
        8: [{ name: 'Обжора', mod: 1 }, { name: 'Скупой', mod: 2 }],
        9: [{ name: 'Остроумный', mod: 0 }, { name: 'Коварный', mod: 1 }],
        10: [{ name: 'Болтливый', mod: 0 }],
        11: [{ name: 'Вероломный', mod: 3 }, { name: 'Злобный', mod: 3 }],
        12: [{ name: 'Высокомерный', mod: 2 }, { name: 'Напыщенный', mod: 0 }]
    };

    var DRAGON_BREATH = [
        { min: 1, max: 5, death: '2' },
        { min: 6, max: 12, death: '2–3' },
        { min: 13, max: 22, death: '2–4' },
        { min: 23, max: 34, death: '2–5' },
        { min: 35, max: 49, death: '2–6' },
        { min: 50, max: 65, death: '2–7' },
        { min: 66, max: 77, death: '2–8' },
        { min: 78, max: 87, death: '2–9' },
        { min: 88, max: 94, death: '2–10' },
        { min: 95, max: 99, death: '2–11' },
        { min: 100, max: Infinity, death: 'автоматически' }
    ];

    var DRAGON_LAIRS = [
        { min: 2, max: 8, id: 'cave', name: 'Пещера' },
        { min: 9, max: 9, id: 'nest', name: 'Открытое горное гнездо' },
        { min: 10, max: 10, id: 'volcano', name: 'Потухший вулкан' },
        { min: 11, max: 12, id: 'ruins', name: 'Руины храма или дворца' }
    ];

    function dragonAgeByRoll(sum) {
        return DRAGON_AGES.filter(function (a) { return sum >= a.min && sum <= a.max; })[0];
    }

    function dragonAgeByStep(step) {
        if (step <= 9) return DRAGON_AGES[0];
        if (step <= 24) return DRAGON_AGES[1];
        return DRAGON_AGES[2];
    }

    function dragonSizeByRoll(sum) {
        return DRAGON_SIZES.filter(function (s) { return sum >= s.min && sum <= s.max; })[0];
    }

    function dragonSizeById(id) {
        return DRAGON_SIZES.filter(function (s) { return s.id === id; })[0];
    }

    function dragonIntByRoll(sum) {
        return DRAGON_INT.filter(function (r) { return sum >= r.min && sum <= r.max; })[0].value;
    }

    function dragonRowByRoll(rows, sum) {
        return rows.filter(function (r) { return sum >= r.min && sum <= r.max; })[0];
    }

    function dragonTraitChoices(knownTraits) {
        var all = [];
        Object.keys(DRAGON_TRAITS).forEach(function (sum) {
            DRAGON_TRAITS[sum].forEach(function (t) { all.push(t); });
        });
        return all;
    }

    function resolveDragonTraits(opts, rng) {
        if (opts.traits) {
            if (!Array.isArray(opts.traits) || opts.traits.length !== 3) throw new Error('Нужно ровно три различные черты');
            var known = opts.traits.map(function (name) {
                var found = dragonTraitChoices().filter(function (t) { return t.name === name; })[0];
                if (!found) throw new Error('Неизвестная черта: ' + name);
                return found;
            });
            var names = known.map(function (t) { return t.name; });
            if (new Set(names).size !== 3) throw new Error('Черты должны быть различными');
            return known.map(function (t) { return { name: t.name, mod: t.mod }; });
        }
        var out = [];
        var used = [];
        var guard = 0;
        while (out.length < 3 && guard++ < 200) {
            var sum = rng.d2d6('2к6 черты нрава');
            var options = DRAGON_TRAITS[sum];
            var chosen;
            if (options.length === 1) chosen = options[0];
            else {
                var choice = opts.traitChoices && opts.traitChoices[out.length];
                if (choice !== 1 && choice !== 2) choice = rng.d6('к6 выбора парной черты') <= 3 ? 1 : 2;
                chosen = options[choice - 1];
            }
            if (used.indexOf(chosen.name) >= 0) continue;
            used.push(chosen.name);
            out.push({ name: chosen.name, mod: chosen.mod });
        }
        if (out.length !== 3) throw new Error('Не удалось получить три различные черты');
        return out;
    }

    function resolveEgoOrGreed(value, table, rng, purpose) {
        if (value && typeof value === 'object') {
            if (isWholeNumber(value.mod)) return { sum: value.sum || null, mod: value.mod, text: value.text || null };
            if (isWholeNumber(value.sum)) value = value.sum;
        }
        var sum;
        if (isWholeNumber(value)) sum = value;
        else sum = rng.d2d6(purpose);
        var row = dragonRowByRoll(table, sum);
        if (!row) throw new Error('Нет строки для суммы ' + sum);
        return { sum: sum, mod: row.mod, text: row.text };
    }

    function dragonAffiliation(ego, greed, traits) {
        var sum = ego.mod + greed.mod + traits.reduce(function (s, t) { return s + t.mod; }, 0);
        return {
            sum: sum,
            id: sum <= -1 ? 'light' : (sum <= 1 ? 'neutral' : 'dark'),
            name: sum <= -1 ? 'Свет' : (sum <= 1 ? 'Нейтралитет' : 'Тьма')
        };
    }

    function dragonBreath(step, actualSize) {
        var range = Math.round((27 + 3 * step) / 5) * 5;
        var strength = Math.floor(actualSize / 10);
        var row = DRAGON_BREATH.filter(function (r) { return strength >= r.min && strength <= r.max; })[0];
        return {
            coneAngle: 45,
            rangeMeters: range,
            strength: strength,
            instantDeath: row ? row.death : 'автоматически',
            save: [
                { min: -Infinity, max: 5, result: 'гибель' },
                { min: 6, max: 8, result: 'два ранения' },
                { min: 9, max: Infinity, result: 'без вреда' }
            ],
            cooldownRounds: 3,
            notes: [
                'Дальность: 27 м + 3 м за возрастную ступень, округление до ближайших 5 м',
                'После выдоха дыхание недоступно три следующих раунда',
                'Устойчивые к огню пропускают проверку мгновенной гибели и сразу делают спасбросок'
            ],
            source: 'Дракон (Вирм). Дыхание'
        };
    }

    function dragonSpeed(ageId, sizeId, wings) {
        var pair = DRAGON_SPEEDS[ageId][sizeId];
        var out = {
            ground: { walk: pair[0], run: pair[0] * 2 },
            fly: wings ? { walk: pair[1], run: pair[1] * 2 } : null,
            note: wings ? 'Наземная скорость и полёт; ускорение удваивает дистанцию' : 'Бескрылый вирм пользуется только наземной скоростью'
        };
        return out;
    }

    function dragonMagicDefense(ageId) {
        return ageId === 'young' ? 1 : (ageId === 'adult' ? 2 : 3);
    }

    function dragonMagic(ageStep, int, affiliation, hasMagicInterest) {
        var group = affiliation === 'light' ? 'light' : (affiliation === 'dark' ? 'dark' : 'special');
        var spells = int >= 10 ? FORMULAS.filter(function (f) { return f.group === group; }).map(function (f) {
            return { id: f.id, name: f.name, modes: f.modes.map(function (m) { return { cost: m.cost, prep: m.prep, save: m.save }; }) };
        }) : [];
        var reserve = 15 * ageStep;
        var rate = hasMagicInterest ? 0.20 : 0.05;
        return {
            magicGift: true,
            magicAccess: int >= 10,
            group: group,
            spells: spells,
            spellCount: spells.length,
            reserve: reserve,
            reserveRecoveryDays: hasMagicInterest ? 14 : 30,
            tension: 0,
            pn: Math.ceil(reserve * rate),
            dailyRate: hasMagicInterest ? '20%' : '5%',
            note: int >= 10 ? 'Врождённая магия использует базовую стоимость режимов; Общие Чары не добавляются' : 'Магический дар есть, но Ум ниже 10 не позволяет применять Чары',
            source: 'Дракон (Вирм). Врождённая магия'
        };
    }

    function createDragon(opts, rng) {
        opts = opts || {};
        var issues = [];
        var ageStep = opts.ageStep;
        var ageCategory = opts.ageCategory ? DRAGON_AGES.filter(function (a) { return a.id === opts.ageCategory; })[0] : null;
        if (ageStep === undefined) {
            var ageRoll = opts.ageCategory ? null : rng.d2d6('2к6 возраста вирма');
            var category = ageCategory || (ageRoll ? dragonAgeByRoll(ageRoll) : null);
            if (!category) throw new Error('Неизвестная возрастная категория: ' + opts.ageCategory);
            return {
                type: 'dragon',
                status: 'needs-age-step',
                ageCategory: category.id,
                ageName: category.name,
                ageStepRange: [category.stepMin, category.stepMax],
                attacks: category.attacks,
                needsAgeStep: true,
                note: 'Возрастную ступень выбирает Рефери в выпавшем диапазоне; случайно не разыгрывается',
                rolls: rng.log(),
                source: 'Дракон (Вирм). Возраст и величина'
            };
        }
        if (!isWholeNumber(ageStep) || ageStep < 1) throw new Error('Возрастная ступень должна быть целым положительным числом');
        ageCategory = ageCategory || dragonAgeByStep(ageStep);
        if (ageStep <= 34 && (ageStep < ageCategory.stepMin || ageStep > ageCategory.stepMax)) {
            throw new Error('Возрастная ступень не соответствует категории');
        }
        if (ageStep > 34) {
            ageCategory = DRAGON_AGES[2];
            issues.push({ code: 'above-34', message: 'Ступень выше 34: книга не даёт отдельной строки ранений и движения; используется древняя строка, требуется авторское уточнение' });
        }

        var size;
        var greatFrom = null;
        if (opts.sizeCategory) {
            size = dragonSizeById(opts.sizeCategory);
            if (!size) throw new Error('Неизвестная категория величины: ' + opts.sizeCategory);
        } else if (opts.encounterResult === 'dragon-great') {
            size = dragonSizeById('great');
            greatFrom = 'table-result';
            issues.push({ code: 'great-ambiguous', message: 'Результат «великий вирм» задаёт категорию «Великий» без броска величины; трактовка ожидает авторского подтверждения' });
        } else {
            var sizeSum = rng.d2d6('2к6 величины вирма');
            size = dragonSizeByRoll(sizeSum);
        }

        var female = opts.sex ? opts.sex === 'female' : rng.d6('к6 пола вирма') <= 2;
        var indicator = size.indicator * (female ? 1.2 : 1);
        var actualSize = indicator * ageStep;
        var int = opts.int !== undefined ? opts.int : dragonIntByRoll(rng.d2d6('2к6 Ума вирма'));
        if (!isWholeNumber(int) || int < 1) throw new Error('Ум должен быть целым положительным');

        var appearance;
        if (opts.appearance) {
            appearance = {
                headRoll: opts.appearance.headRoll || null,
                scalesRoll: opts.appearance.scalesRoll || null,
                head: opts.appearance.head,
                scales: opts.appearance.scales,
                featuresRoll: opts.appearance.featuresRoll || null,
                features: (opts.appearance.features || []).slice(),
                wings: opts.appearance.wings !== undefined ? Boolean(opts.appearance.wings) : (opts.appearance.features || []).indexOf('Крылья') >= 0
            };
        } else {
            var headRoll = rng.uniform1to10('1–10 головы вирма');
            var scalesRoll = rng.uniform1to10('1–10 чешуи вирма');
            var featuresRoll = rng.d2d6('2к6 признаков вирма');
            appearance = {
                headRoll: headRoll,
                scalesRoll: scalesRoll,
                head: DRAGON_HEADS[headRoll - 1],
                scales: DRAGON_SCALES[scalesRoll - 1],
                featuresRoll: featuresRoll,
                features: DRAGON_FEATURE_SETS[featuresRoll].slice(),
                wings: DRAGON_FEATURE_SETS[featuresRoll].indexOf('Крылья') >= 0
            };
        }

        var ego = resolveEgoOrGreed(opts.egoism, DRAGON_EGO, rng, '2к6 эгоизма вирма');
        var greed = resolveEgoOrGreed(opts.greed, DRAGON_GREED, rng, '2к6 алчности вирма');
        var traits = resolveDragonTraits(opts, rng);
        var affiliation = dragonAffiliation(ego, greed, traits);
        var interests = opts.interests ? opts.interests.slice() : rollInterests(rng);
        var hasMagicInterest = opts.hasMagicInterest !== undefined ? Boolean(opts.hasMagicInterest) : interests.indexOf('magic') >= 0;
        var magic = dragonMagic(ageStep, int, affiliation.id, hasMagicInterest);
        var breath = dragonBreath(ageStep, actualSize);
        var wounds = DRAGON_WOUNDS[ageCategory.id][size.id];
        var speed = dragonSpeed(ageCategory.id, size.id, appearance.wings);
        var scaleArmor = appearance.scales.indexOf('пластины') >= 0 || appearance.scales.indexOf('щитк') >= 0 ? 5 : 4;

        return {
            type: 'dragon',
            status: 'resolved',
            ageCategory: ageCategory.id,
            ageName: ageCategory.name,
            ageStep: ageStep,
            ageYears: ageStep * 30,
            ageStepRange: [ageCategory.stepMin, ageCategory.stepMax],
            sizeCategory: size.id,
            sizeName: size.name,
            sizeIndicator: indicator,
            actualSize: actualSize,
            female: female,
            sex: female ? 'female' : 'male',
            attacks: ageCategory.attacks,
            wounds: wounds,
            speed: speed,
            int: int,
            appearance: appearance,
            scaleArmor: scaleArmor,
            ancientOnlyMagic: ageCategory.id === 'ancient',
            egoism: ego,
            greed: greed,
            traits: traits,
            affiliation: affiliation.id,
            affiliationName: affiliation.name,
            affiliationSum: affiliation.sum,
            interests: interests,
            breath: breath,
            magic: magic,
            magicSaveBonus: dragonMagicDefense(ageCategory.id),
            greatFrom: greatFrom,
            beyondTable: ageStep > 34,
            issues: issues,
            rolls: rng.log(),
            source: 'Приложение I. Дракон (Вирм)'
        };
    }

    function createDragonForEncounter(id, opts, rng) {
        var o = Object.assign({}, opts || {});
        if (id === 'dragon-great') o.encounterResult = 'dragon-great';
        return createDragon(o, rng);
    }

    function rollDragonLair(opts, rng) {
        opts = opts || {};
        var sum = rng.d2d6('2к6 логова вирма');
        var row = DRAGON_LAIRS.filter(function (l) { return sum >= l.min && sum <= l.max; })[0];
        return {
            type: 'lair',
            roll: sum,
            kind: row.id,
            name: row.name,
            entrance: 'Не менее 15 м шириной и 6 м высотой; размеры увеличивают при необходимости',
            mainHall: 'Зал, достаточно просторный для самого вирма',
            hoardInMainHall: 'Не менее 4/5 клада',
            restOfHoard: 'Там, куда вирм способен добраться за две минуты',
            wingedExit: Boolean(opts.winged),
            source: 'Дракон (Вирм). Логово'
        };
    }

    function dragonLairState(opts, rng) {
        opts = opts || {};
        if (opts.knownState) {
            var known = opts.knownState;
            if (['absent', 'asleep', 'awake'].indexOf(known) < 0) throw new Error('Неизвестное состояние хозяина: ' + known);
            return {
                state: known,
                source: 'known',
                returnsInMinutes: known === 'absent' ? (opts.returnsInMinutes || null) : null,
                note: 'Состояние известно; бросок не выполняется'
            };
        }
        var sum = rng.d2d6('2к6 состояния хозяина логова');
        if (sum <= 3) {
            var minutes = rng.d6('к6 минут до возвращения');
            return { state: 'absent', roll: sum, returnsInMinutes: minutes, note: 'Отсутствует; вернётся через к6 минут', source: 'Дракон (Вирм). Логово' };
        }
        if (sum <= 8) return { state: 'asleep', roll: sum, returnsInMinutes: null, source: 'Дракон (Вирм). Логово' };
        return { state: 'awake', roll: sum, returnsInMinutes: null, source: 'Дракон (Вирм). Логово' };
    }

    function dragonPairingDuration(rng) {
        var first;
        do { first = rng.d6('к6 продолжительности пары'); } while (first === 6);
        var add = rng.uniform1to10('1–10 добавки к продолжительности пары');
        return (first - 1) * 10 + add;
    }

    function dragonPairing(opts, rng) {
        opts = opts || {};
        if (!opts.hasLoveInterest) {
            return { status: 'not-interested', note: 'Только вирмы с интересом «Любовь» размножаются', rolls: [] };
        }
        var check = rng.d2d6('2к6 ежегодной проверки пары');
        if (check > 3) {
            return { status: 'no-pair', check: check, note: 'В этом году второй вирм не появляется', source: 'Дракон (Вирм). Потомство' };
        }
        var duration = dragonPairingDuration(rng);
        var femaleFertile = Boolean(opts.female && opts.ageStep >= 10 && opts.ageStep <= 29);
        return {
            status: 'pair',
            check: check,
            durationDays: duration,
            femaleFertile: femaleFertile,
            note: 'В логове появляется второй дракон; продолжительность совместного пребывания 1–50 дней',
            source: 'Дракон (Вирм). Потомство'
        };
    }

    function dragonEggs(opts, rng) {
        opts = opts || {};
        if (!opts.female || opts.ageStep < 10 || opts.ageStep > 29) {
            return { status: 'not-fertile', note: 'Самка спаривается и приносит потомство со ступеней 10–29 включительно', eggs: [] };
        }
        var count = rng.d6('к6 яиц');
        var eggs = [];
        for (var i = 0; i < count; i++) {
            var fertRoll = rng.d6('к6 оплодотворения яйца');
            var fertilized = fertRoll <= 3;
            eggs.push({
                number: i + 1,
                fertilized: fertilized,
                incubationYears: fertilized ? 30 : null,
                crumbleYears: fertilized ? null : rng.d3('к3 лет до рассыпания')
            });
        }
        return {
            status: 'eggs',
            count: count,
            eggs: eggs,
            incubationYears: 30,
            note: 'Через шесть месяцев после спаривания; оплодотворённые созревают 30 лет, неоплодотворённые рассыпаются через к3 года',
            source: 'Дракон (Вирм). Потомство'
        };
    }

    function dragonHoardFor(dragon, opts, rng) {
        if (!dragon || !dragon.ageStep) throw new Error('Для клада нужна возрастная ступень вирма');
        return generateHoard({
            profile: 'dragon',
            ageStep: dragon.ageStep,
            interests: dragon.interests || [],
            maximum: Boolean(opts && opts.maximum),
            state: opts && opts.state
        }, rng);
    }

    // <<< II.3B DRAGONS <<<

    // >>> II.4A BESTIARY >>>
    // Appendix I matrix and private encounter procedures. This layer is pure
    // data/calculation: it never touches the DOM and never rerolls known data.

    var BESTIARY_TRAIT_KEYS = [
        'affiliation', 'forms', 'immunities', 'vulnerabilities', 'saves',
        'abilities', 'equipment', 'surprise', 'companions', 'reinforcements',
        'personal', 'lairTreasure', 'special'
    ];

    var BESTIARY_AFFILIATION = {
        dragon: 'varies', 'dragon-great': 'varies',
        anakim: 'dark', alv: 'neutral', bugbear: 'neutral',
        'will-o-wisp': 'neutral', goblin: 'neutral', dwarf: 'neutral',
        ogre: 'neutral', changeling: 'neutral', trau: 'neutral',
        troll: 'neutral', 'troll-lord': 'neutral', 'troll-king': 'neutral',
        tengu: 'varies', fairy: 'neutral', 'dark-elf': 'neutral',
        elf: 'neutral', al: 'dark', ghoul: 'neutral', djinn: 'varies',
        ifrit: 'neutral', naga: 'varies', rakshasa: 'dark', tigbanua: 'dark',
        hamadryad: 'neutral', dryad: 'neutral', unicorn: 'light',
        'unicorn-goat': 'light', 'unicorn-horse': 'light',
        'unicorn-ktesias': 'light', 'unicorn-oryx': 'light',
        centaur: 'neutral', minotaur: 'neutral', nymph: 'neutral',
        'nymph-nereid': 'neutral', 'nymph-oread': 'neutral',
        'nymph-naiad': 'neutral', satyr: 'neutral', cyclops: 'neutral',
        vampire: 'dark', basilisk: 'dark', hydra: 'dark',
        hippogriff: 'dark', griffin: 'dark', 'hydra-spawn': 'dark',
        'ceryneian-hind': 'neutral', 'nemean-lion': 'dark',
        'sea-serpent': 'varies', 'sea-serpent-small': 'varies',
        'sea-serpent-common': 'varies', 'sea-serpent-giant': 'varies',
        roc: 'light', 'roc-female': 'light', 'roc-male': 'light',
        'stymphalian-bird': 'neutral', sphinx: 'dark',
        'sphinx-beast': 'dark', chimera: 'dark', aitvaras: 'neutral',
        pegasus: 'light', human: 'varies', 'human-soldiers': 'varies',
        'human-bandits': 'varies', 'human-peasants': 'varies',
        'human-spellcaster': 'varies', 'human-hunter': 'varies',
        'human-woodcutter': 'varies', 'human-shepherd': 'varies',
        'human-drover': 'varies', 'human-guide': 'varies',
        'human-caravan': 'varies', 'human-fishermen': 'varies',
        'human-ferryman': 'varies'
    };

    var BESTIARY_EXTRA = {
        dragon: { forms: ['юный', 'взрослый', 'древний'], abilities: ['возраст', 'величина', 'облик', 'дыхание', 'врождённая магия', 'интересы', 'клад'], special: 'dragon' },
        'dragon-great': { forms: ['великий'], abilities: ['см. «Дракон (Вирм)»'], special: 'dragon' },
        anakim: {
            forms: ['обычный', 'владеющий магией'],
            vulnerabilities: ['железное и стальное оружие наносит двойные ранения'],
            abilities: ['Ум 2к6', 'врождённая магия Тьмы при Уме 10+', 'ПН 18', 'удар отбрасывает'],
            equipment: ['оружие и доспех из цветного металла', 'зачарование по отдельным порогам'],
            companions: ['вне замка к3 грифона', 'в замке 2к6 грифонов'],
            personal: ['1–10 самоцветов', '10–100 серебряных монет вне замка'],
            lairTreasure: ['клад вирма 20-й ступени с интересом «Любовь»'],
            special: 'anakim'
        },
        'astral-corpse': {
            immunities: ['Ослабление', 'обычное оружие'],
            vulnerabilities: ['магия', 'зачарованное оружие'],
            abilities: ['бесплотность', 'овладение телом', 'прикосновение: спасбросок 9+'],
            saves: [{ against: 'прикосновение', threshold: 9, note: 'при провале тело захвачено на к6 минут' }],
            special: 'astral-corpse'
        },
        alv: {
            abilities: ['+2 к спасброскам против Чар', 'физическое тело только ночью', '6 раундов в Мире', 'не владеет магией'],
            saves: [{ against: 'Чары', threshold: '+2', note: 'прибавка' }],
            companions: ['призыв: один альв Песней Малых владык или трое Руной Астрального владыки'],
            special: 'alv'
        },
        bugbear: {
            vulnerabilities: ['железное и стальное оружие наносит двойные ранения', '−1 к спасброску против Жгучего света'],
            abilities: ['замена десятой части гоблинов', 'не менее 15 в гоблинском логове'],
            saves: [{ against: 'Жгучий свет', threshold: -1, note: 'штраф' }],
            special: 'bugbear'
        },
        'will-o-wisp': {
            immunities: ['Ослабление', 'обычное оружие'],
            vulnerabilities: ['магия'],
            abilities: ['зов в топь', 'спасение в течение четырёх минут', 'нет логова и сокровищ'],
            saves: [{ against: 'зов в топь', threshold: 7, note: 'каждый человек в отряде' }],
            lairTreasure: [],
            special: 'will-o-wisp'
        },
        goblin: {
            vulnerabilities: ['железное и стальное оружие наносит двойные ранения'],
            abilities: ['видит в темноте', 'избегает дневного света', 'боится железа'],
            equipment: ['вне логова без доспехов', 'пятая часть логова в кожаных доспехах', 'король: ПН 12, Общие Чары ≤3 кроме Телепатии'],
            personal: ['к6 бронзовых', 'в доспехе 10–100 бронзовых', 'король 10–100 золотых и к3 украшения'],
            lairTreasure: ['в логове количество сокровищ удваивается'],
            special: 'goblin'
        },
        dwarf: {
            immunities: ['особое действие железа'],
            abilities: ['видит в темноте как человек в сумерках', 'мастера рун и владыки рун', 'шесть видов отрядов'],
            equipment: ['всегда металлическое оружие и доспехи', 'мастер рун: зачарованный доспех, ПН 12, первые 3 Руны и 2 Песни', 'владыка рун: зачарованные доспех и оружие, ПН 18, первые 8 Рун и 6 Песен', 'король: ПН 24, все 16 Рун и 10 Песен'],
            personal: ['дварф к6 бронзовых вне логова', 'мастер рун к3 серебряных', 'владыка рун 1–10 серебряных', 'король 10–100 серебряных'],
            special: 'dwarf'
        },
        ogre: {
            abilities: ['бревно: тяжёлое двуручное, 2 ранения', 'кулак: 1 ранение', 'камень: 1 ранение, 10/20/30 м'],
            personal: ['на 11–12 (2к6) 1–10 бронзовых'],
            special: 'ogre'
        },
        changeling: {
            abilities: ['выглядит как человек', '+1 к БА, +2 с оружием', 'разоблачение водой или смехом'],
            special: 'changeling'
        },
        trau: {
            abilities: ['удар дубиной сбивает с ног', 'может расколоть деревянный щит', 'детёныш: 9 ранений'],
            personal: ['на 11–12 (2к6) к3 самоцветов'],
            special: 'trau'
        },
        troll: {
            abilities: ['без предводителя Мораль не проверяет', 'владыки и короли', 'магия владык и королей'],
            equipment: ['рядовой: дубина или каменный топор, без доспеха', 'владыка: цветной металл', 'король: зачарованные оружие и доспех'],
            personal: ['на 11–12 (2к6) 1–10 бронзовых'],
            lairTreasure: ['общий клад племени: 100–600 золотых, 1–100 самоцветов, 1–10 прочих'],
            special: 'troll'
        },
        'troll-lord': { abilities: ['ПН 18', 'два пути обучения'], equipment: ['оружие и доспех из цветного металла'], special: 'troll' },
        'troll-king': { abilities: ['ПН 24', 'репертуар в пределах последовательности народа'], equipment: ['зачарованные оружие и доспех'], special: 'troll' },
        'troll-horse': { abilities: ['избегает дневного света'], special: 'troll-horse' },
        tengu: {
            abilities: ['ястребиное зрение', 'кожаный доспех', '+1 к БА с копьём и коротким луком'],
            equipment: ['кожаный доспех', 'копьё или короткий лук'],
            reinforcements: ['каждые 3 минуты 11–20 воинов, всего к6 отрядов'],
            special: 'tengu'
        },
        fairy: {
            abilities: ['невидимость по желанию', 'первое ранение в ближнем бою от крупного существа убивает', 'похищение детей', 'Песни и Руны по рангу'],
            special: 'fairy'
        },
        'dark-elf': {
            vulnerabilities: ['железное и стальное оружие наносит двойные ранения', 'прямой солнечный свет, Свет и Жгучий свет превращают в камень'],
            abilities: ['видит в полной темноте', 'не владеет магией', 'ложный проводник', 'засада по четыре на путника'],
            equipment: ['десятая часть в кольчугах, остальные в кожаных доспехах'],
            special: 'dark-elf'
        },
        elf: {
            abilities: ['конный отряд далее 10 гексов от замка', 'маги входят в численность', 'принцы и Мастера', 'человеческие Общие Чары ≤6'],
            equipment: ['луки и мечи', 'принцы и Мастера: зачарованные мечи и доспехи из цветного металла', 'Мастер: ещё два магических предмета'],
            special: 'elf'
        },
        'elf-horse': { vulnerabilities: ['дневной свет и железо как на эльфа'], abilities: ['скачет всю ночь без Утомления'], special: 'elf-horse' },
        al: { abilities: ['облик человека пять раз в сутки'], equipment: ['большие ножницы'], special: 'al' },
        ghoul: { abilities: ['облик человека пять раз в сутки', 'совет гуля'], saves: [{ against: 'совет гуля', threshold: 8, note: 'спасбросок против Чар' }], lairTreasure: ['клад джинна 1-й ступени'], special: 'ghoul' },
        djinn: {
            forms: ['обычный', 'повелитель'],
            immunities: ['огонь', 'Ослабление'],
            abilities: ['врождённая невидимость', 'врождённое Безумие', 'Ветер', 'Вдохновение', 'Смена облика', 'ПН 20 / 40 у повелителя'],
            special: 'djinn'
        },
        ifrit: {
            immunities: ['огонь', 'Ослабление'],
            abilities: ['полёт', 'Безумие без Напряжения', 'Ветер', 'Вдохновение', 'Смена облика', 'ПН 40', 'заточение умножает ранения, ПН и сокровища одним множителем'],
            special: 'ifrit'
        },
        naga: {
            immunities: ['Ослабление'],
            abilities: ['яд: доза на каждые два ранения', 'самоцвет во лбу: 1000 серебряных за полное ранение', 'подводный дворец'],
            special: 'naga'
        },
        rakshasa: { abilities: ['смена облика до четырёх раз в сутки', 'ядовитые ногти'], vulnerabilities: ['дневный свет: +2 к спасброскам против его Чар'], lairTreasure: ['клад джинна'], special: 'rakshasa' },
        tigbanua: { abilities: ['засада 1–3 (к6)', 'кошачьи предупреждают о засаде'], lairTreasure: [], special: 'tigbanua' },
        hamadryad: { immunities: ['Ослабление'], vulnerabilities: ['гибель дуба', 'разлука более часа'], abilities: ['зов', 'плен к6 недель'], saves: [{ against: 'зов', threshold: 4, note: 'за каждую зовущую гамадриаду' }], special: 'hamadryad' },
        dryad: { abilities: ['+2 к уклонению в родном лесу', 'очарование мужчин', 'спутники: воин или к6 сатиров'], saves: [{ against: 'очарование', threshold: 3, note: 'каждый мужчина' }], lairTreasure: ['на 8+ (2к6) два броска по таблице сокровищ'], special: 'dryad' },
        unicorn: { forms: ['козлоподобный', 'конеподобный', 'Ктесия', 'орикс'], abilities: ['рог-аликорн', 'поимка только девственницей'], special: 'unicorn' },
        'unicorn-goat': { forms: ['козлоподобный'], special: 'unicorn' },
        'unicorn-horse': { forms: ['конеподобный'], special: 'unicorn' },
        'unicorn-ktesias': { forms: ['Ктесия'], special: 'unicorn' },
        'unicorn-oryx': { forms: ['орикс'], special: 'unicorn' },
        centaur: { abilities: ['стойбище', 'реакция по таблице', 'три отдельных броска 2к6'], lairTreasure: ['один бросок по таблице сокровищ'], special: 'centaur' },
        leshy: { immunities: ['Ослабление'], abilities: ['облик от ребёнка до дерева', 'метание валунов'], special: 'leshy' },
        minotaur: { abilities: ['в логове нападает всегда, вне — на 7+ (2к6)'], lairTreasure: ['на 4–5 (2к6) один бросок по таблице сокровищ'], special: 'minotaur' },
        nymph: { immunities: ['Ослабление'], abilities: ['смена облика до десяти раз в сутки', 'зов', 'плен'], saves: [{ against: 'зов', threshold: 4, note: 'каждый мужчина' }], lairTreasure: ['на 7–8 (2к6) три броска по таблице сокровищ'], special: 'nymph' },
        'nymph-nereid': { forms: ['нереида'], special: 'nymph' },
        'nymph-oread': { forms: ['ореада'], special: 'nymph' },
        'nymph-naiad': { forms: ['наяда'], special: 'nymph' },
        satyr: { abilities: ['свирель: спасбросок 2', 'музыка заставляет следовать'], saves: [{ against: 'свирель', threshold: 2, note: 'один раз за встречу' }], personal: ['свирель; на 4–5 (2к6) стоит 2–20 золотых'], special: 'satyr' },
        cyclops: { abilities: ['дубина: 2 ранения и сбивает', 'валун: 2 ранения в радиусе 3 м', 'проклятие убийцы'], saves: [{ against: 'проклятие', threshold: 4, note: 'общий спасбросок отряда' }], lairTreasure: ['два броска по таблице сокровищ', 'стадо 10–100 овец по 3 серебряных'], special: 'cyclops' },
        aspidochelone: { immunities: ['обычное оружие'], vulnerabilities: ['магия', 'зачарованное оружие', 'осадные орудия'], special: 'aspidochelone' },
        vampire: { forms: ['человек', 'облако тумана', 'волк', 'кошка', 'крыса', 'сова', 'муха'], immunities: ['Ослабление'], vulnerabilities: ['серебряное оружие', 'зачарованное оружие', 'магия'], abilities: ['охота', 'облики', 'отпугивание', 'упокоение', 'обращение'], saves: [{ against: 'очарование жертвы', threshold: 10, note: 'жертва' }], special: 'vampire' },
        basilisk: { immunities: ['очарование', 'подчинение'], abilities: ['прикосновение: спасбросок 13', 'дыхание дробит камень', 'уничтожает растения'], saves: [{ against: 'прикосновение', threshold: 13, note: 'при провале смерть' }], special: 'basilisk' },
        hydra: { immunities: ['Ослабление', 'оружие и магия против тела'], abilities: ['девять голов', 'центральная голова бессмертна', 'яд', 'отсечение и рост', 'прижигание', 'зубы'], special: 'hydra' },
        hippogriff: { affiliation: 'dark', abilities: ['полёт', 'рух всегда нападает'], lairTreasure: [], special: 'hippogriff' },
        griffin: { abilities: ['всегда нападает на конные отряды', 'гнездо удваивает число', 'гнездо: к6 бросков сокровищ'], special: 'griffin' },
        'hydra-spawn': { immunities: ['Ослабление', 'обычное оружие'], abilities: ['посев зубов', 'оживление', 'приказ', 'обездвиживание после двух ранений', 'условия гибели'], lairTreasure: [], special: 'hydra-spawn' },
        'ceryneian-hind': { vulnerabilities: ['проклятие убийцы'], abilities: ['убегает', 'загнанная защищается рогами'], saves: [{ against: 'проклятие убийцы', threshold: 8, note: 'спутники — 2' }], personal: ['два золотых рога по 200 золотых'], special: 'ceryneian-hind' },
        lycanthrope: { forms: ['человек', 'волк', 'медведь', 'лев'], vulnerabilities: ['обычное оружие — половина ранений', 'серебро и особые наконечники — полные'], abilities: ['проклятие', 'оберег', 'настоящее имя'], special: 'lycanthrope' },
        'lycanthrope-human': { forms: ['человек'], special: 'lycanthrope' },
        'lycanthrope-wolf': { forms: ['волк'], special: 'lycanthrope' },
        'lycanthrope-bear': { forms: ['медведь'], special: 'lycanthrope' },
        'lycanthrope-lion': { forms: ['лев'], special: 'lycanthrope' },
        'sea-serpent': { forms: ['малый', 'обычный', 'исполинский'], abilities: ['величина в море по к6', 'укус: спасбросок 9+', 'кораблекрушение'], special: 'sea-serpent' },
        'sea-serpent-small': { forms: ['малый'], special: 'sea-serpent' },
        'sea-serpent-common': { forms: ['обычный'], special: 'sea-serpent' },
        'sea-serpent-giant': { forms: ['исполинский'], special: 'sea-serpent' },
        'nemean-lion': { immunities: ['обычные клинки'], vulnerabilities: ['зачарованное оружие', 'магия'], abilities: ['+1 к БЗ', '+3 к спасброскам против Чар', 'оглушение дубиной'], saves: [{ against: 'Чары', threshold: 3, note: 'прибавка' }], personal: ['шкура стоит 200 золотых'], special: 'nemean-lion' },
        roc: { forms: ['самка', 'самец', 'яйцо', 'новорождённый', 'оперившийся', 'подросший'], abilities: ['разумный орёл', 'точная таблица ранений по стадии', 'первый полёт подросшего'], lairTreasure: ['2к6: 2–5 нет, 6–8 к6 самоцветов, 9–12 2к6 самоцветов'], special: 'roc' },
        'roc-female': { forms: ['самка'], special: 'roc' },
        'roc-male': { forms: ['самец'], special: 'roc' },
        'stymphalian-bird': { abilities: ['перо-дротик', 'вне полёта +4 к БЗ'], special: 'stymphalian-bird' },
        sphinx: { abilities: ['загадка', 'вмешательство: спасбросок 15', 'человеческая голова'], saves: [{ against: 'вмешательство', threshold: 15, note: 'при провале смерть' }], lairTreasure: ['на 4–5 (2к6) один бросок'], special: 'sphinx' },
        'sphinx-beast': { abilities: ['звериная голова: баран 1–3, ястреб 4–6', 'всегда нападает на нейтральных и Свет'], lairTreasure: ['на 4–5 (2к6) один бросок'], special: 'sphinx' },
        chimera: { abilities: ['три головы', 'козлиная голова: огонь 1–3 (к6)', 'змеиная голова: яд'], special: 'chimera' },
        aitvaras: { abilities: ['служба', 'кража', 'самоцвет раз в месяц'], special: 'aitvaras' },
        salamander: { immunities: ['Ослабление'], vulnerabilities: ['огонь не действует на драконов, джиннов, ифритов'], abilities: ['прикосновение: спасбросок 9+'], special: 'elemental' },
        'magma-lizard': { immunities: ['Ослабление'], abilities: ['жар в радиусе 6 м'], special: 'elemental' },
        sylph: { immunities: ['Ослабление'], abilities: ['удары воздухом', 'разумен'], special: 'elemental' },
        thunderbird: { immunities: ['Ослабление'], abilities: ['буря'], special: 'elemental' },
        undine: { immunities: ['Ослабление'], abilities: ['удары', 'дружелюбна к людям'], special: 'elemental' },
        'kin-mymidon': { immunities: ['Ослабление'], abilities: ['вода в радиусе 6 м'], special: 'elemental' },
        gnome: { immunities: ['Ослабление'], vulnerabilities: ['серебро: Яд'], abilities: ['проходит сквозь землю', 'облик огра'], special: 'elemental' },
        'son-of-gaia': { immunities: ['Ослабление'], abilities: ['сотрясение земли', 'неуязвим, пока касается земли'], special: 'elemental' },
        etetraum: { immunities: ['Ослабление'], vulnerabilities: ['магия', 'зачарованное оружие'], abilities: ['искажение эфира', 'Безумие'], special: 'elemental' },
        'astral-well': { immunities: ['Ослабление'], abilities: ['перенос в Астрал'], special: 'elemental' },
        wolf: { abilities: ['преследование по следу'], personal: ['шкура 2к6 бронзовых'], special: 'wolf' },
        viper: { abilities: ['засада', 'яд'], saves: [{ against: 'яд', threshold: '+2', note: 'поправка' }], special: 'viper' },
        hippocamp: { abilities: ['дышит под водой и на воздухе'], lairTreasure: [], special: 'hippocamp' },
        boar: { immunities: ['Ослабление'], abilities: ['секач, свиньи и поросята'], special: 'boar' },
        'goat-sheep': { abilities: ['стада у циклопов', '30 рационов'], special: 'goat-sheep' },
        goat: { abilities: ['стада у циклопов'], special: 'goat-sheep' },
        sheep: { abilities: ['шерсть', '30 рационов'], special: 'goat-sheep' },
        lion: { abilities: ['засада 1–3 (к6)'], personal: ['шкура 1–5 бронзовых'], special: 'lion' },
        horse: { abilities: ['табун 3–30', 'поимка', 'приручение'], special: 'horse' },
        bear: { abilities: ['1–4 медведя по к6', 'медведица Мораль не проверяет'], personal: ['шкура 1–5 бронзовых'], special: 'bear' },
        mule: { abilities: ['одичавшие группы 2–20'], special: 'mule' },
        'mule-packed': { abilities: ['поклажа'], special: 'mule' },
        monkey: { forms: ['самец', 'самка', 'детёныш'], abilities: ['30% самцов, 40% самок, 30% детёнышей'], special: 'monkey' },
        'monkey-male': { forms: ['самец'], special: 'monkey' },
        'monkey-female': { forms: ['самка'], special: 'monkey' },
        pegasus: { abilities: ['летает', 'седло только с чистой совестью'], special: 'pegasus' },
        python: { abilities: ['захват и удушение'], special: 'python' },
        tiger: { abilities: ['засада 1–3 (к6)', 'сбивает с ног'], personal: ['шкура 2к6 бронзовых'], special: 'tiger' },
        aurochs: { forms: ['бык', 'корова', 'телёнок'], abilities: ['стадо', 'бык атакует при приближении на 18 м'], special: 'aurochs' },
        'aurochs-bull': { forms: ['бык'], special: 'aurochs' },
        'aurochs-cow': { forms: ['корова'], special: 'aurochs' },
        human: { abilities: ['занятие, подготовка и намерения — Рефери'], special: 'human' },
        'human-soldiers': { abilities: ['численность 2к6', 'состав 7×11', 'вооружение, доспехи и щиты'], special: 'human-soldiers' },
        'human-bandits': { abilities: ['как солдаты', 'подготовка по прошлым занятиям'], special: 'human-bandits' },
        'human-peasants': { abilities: ['купцы, обоз или крестьяне'], special: 'human-peasants' },
        'human-spellcaster': { abilities: ['Ум, ПН, формулы, путь, спутники'], special: 'human-spellcaster' },
        'human-hunter': { abilities: ['занятие человека'], special: 'human' },
        'human-woodcutter': { abilities: ['занятие человека'], special: 'human' },
        'human-shepherd': { abilities: ['занятие человека'], special: 'human' },
        'human-drover': { abilities: ['занятие человека'], special: 'human' },
        'human-guide': { abilities: ['занятие человека'], special: 'human' },
        'human-caravan': { abilities: ['обоз'], special: 'human-peasants' },
        'human-fishermen': { abilities: ['занятие человека'], special: 'human' },
        'human-ferryman': { abilities: ['занятие человека'], special: 'human' }
    };

    function bestiaryBuildRecord(entry) {
        var extra = BESTIARY_EXTRA[entry.id] || {};
        var traits = {};
        BESTIARY_TRAIT_KEYS.forEach(function (key) {
            if (Object.prototype.hasOwnProperty.call(extra, key)) traits[key] = extra[key];
            else if (key === 'affiliation' && Object.prototype.hasOwnProperty.call(BESTIARY_AFFILIATION, entry.id)) traits[key] = BESTIARY_AFFILIATION[entry.id];
            else traits[key] = null;
        });
        traits.unknown = BESTIARY_TRAIT_KEYS.filter(function (key) { return traits[key] === null; });
        return {
            id: entry.id,
            name: entry.name,
            group: entry.group,
            source: entry.source,
            stats: entry,
            traits: traits
        };
    }

    function bestiaryBuildAll() {
        var out = [];
        REGISTRY_LIST.forEach(function (entry) { out.push(bestiaryBuildRecord(entry)); });
        return out;
    }

    var BESTIARY = bestiaryBuildAll();
    var BESTIARY_BY_ID = {};
    BESTIARY.forEach(function (record) { BESTIARY_BY_ID[record.id] = record; });

    function bestiaryGet(id) {
        if (!BESTIARY_BY_ID[id]) throw new Error('Неизвестная статья бестиария: ' + id);
        return BESTIARY_BY_ID[id];
    }

    function bestiaryResolve(id, opts) {
        opts = opts || {};
        var record = bestiaryGet(id);
        return {
            id: record.id,
            name: record.name,
            group: record.group,
            source: record.source,
            stats: record.stats,
            traits: record.traits,
            population: opts.population || record.stats.number,
            known: opts.known || null,
            special: record.traits.special || null
        };
    }

    // ---------- private procedures (II.4a) ----------

    function bestiaryAnakim(opts, rng) {
        opts = opts || {};
        var int = opts.int !== undefined ? opts.int : rng.d2d6('2к6 Ума анакима');
        if (!isWholeNumber(int) || int < 1) throw new Error('Ум анакима должен быть целым положительным');
        var magic = int >= 10;
        var thresholds = magic ? { weapon: 9, armor: 7 } : { weapon: 11, armor: 10 };
        var weaponRoll = opts.weaponRoll !== undefined ? opts.weaponRoll : null;
        var armorRoll = opts.armorRoll !== undefined ? opts.armorRoll : null;
        var weaponEnchanted = opts.weaponEnchanted !== undefined ? Boolean(opts.weaponEnchanted) : null;
        var armorEnchanted = opts.armorEnchanted !== undefined ? Boolean(opts.armorEnchanted) : null;
        if (weaponEnchanted === null) {
            if (weaponRoll === null) weaponRoll = rng.d2d6('2к6 зачарования оружия анакима');
            weaponEnchanted = weaponRoll >= thresholds.weapon;
        }
        if (armorEnchanted === null) {
            if (armorRoll === null) armorRoll = rng.d2d6('2к6 зачарования доспеха анакима');
            armorEnchanted = armorRoll >= thresholds.armor;
        }
        var location = opts.location || 'wild';
        if (['wild', 'castle'].indexOf(location) < 0) throw new Error('Место анакима: wild или castle');
        var griffins = opts.griffins !== undefined ? opts.griffins : (location === 'castle' ? rng.d2d6('2к6 грифонов в замке') : rng.d3('к3 грифонов вне замка'));
        var captives = 0;
        var captivesRoll = null;
        if (location === 'castle') {
            if (opts.captives !== undefined) captives = opts.captives;
            else {
                captivesRoll = rng.d2d6('2к6 пленниц в замке');
                captives = captivesRoll >= 8 ? rng.d6('к6 пленниц') : 0;
            }
        }
        var spells = magic ? {
            status: 'referee',
            candidates: FORMULAS.filter(function (f) { return f.group === 'dark'; }).map(function (f) { return { id: f.id, name: f.name }; })
        } : { status: 'none' };
        var weapon = null;
        var armor = null;
        if (weaponEnchanted) weapon = opts.generateEquipment ? rollSword({}, rng) : { status: 'referee', note: 'Свойства оружия по Приложению III' };
        if (armorEnchanted) armor = opts.generateEquipment ? rollArmorShield(rng) : { status: 'referee', note: 'Свойства доспеха по Приложению III' };
        var hoard = opts.withHoard ? anakimHoard({ state: opts.state }, rng) : null;
        return {
            id: 'anakim',
            int: int,
            magicAccess: magic,
            pn: 18,
            spells: spells,
            weaponEnchanted: weaponEnchanted,
            weaponRoll: weaponRoll,
            weaponThreshold: thresholds.weapon,
            weapon: weapon,
            armorEnchanted: armorEnchanted,
            armorRoll: armorRoll,
            armorThreshold: thresholds.armor,
            armor: armor,
            location: location,
            griffins: griffins,
            captives: captives,
            captivesRoll: captivesRoll,
            hoard: hoard,
            source: 'Приложение I. Анаким'
        };
    }

    function bestiaryDjinn(opts, rng) {
        opts = opts || {};
        var affiliation = opts.affiliation;
        if (affiliation === undefined) {
            var a = rng.d6('к6 принадлежности джинна');
            affiliation = a <= 2 ? 'light' : (a <= 4 ? 'neutral' : 'dark');
        }
        var invisible = opts.invisible !== undefined ? Boolean(opts.invisible) : rng.d6('к6 невидимости джинна') <= 3;
        var lord = Boolean(opts.lord);
        var spells = ['special-wind', 'special-inspiration', 'special-shapeshift'].map(function (id) {
            var f = FORMULA_BY_ID[id];
            return { id: f.id, name: f.name, modes: f.modes.map(function (m) { return { cost: m.cost, prep: m.prep, save: m.save }; }) };
        });
        return {
            id: lord ? 'djinn-lord' : 'djinn',
            affiliation: affiliation,
            lord: lord,
            wounds: lord ? 9 : 5,
            attacks: lord ? 4 : 2,
            pn: lord ? 40 : 20,
            innate: {
                invisibility: invisible,
                insanity: true,
                tension: 0,
                note: 'Врождённые способности не накапливают Напряжение'
            },
            spells: spells,
            lair: opts.withLair ? { status: 'referee', note: 'Логово готовится отдельно; II.4c' } : null,
            source: 'Приложение I. Джинн'
        };
    }

    function bestiaryIfrit(opts, rng) {
        opts = opts || {};
        var trapped = opts.trapped;
        if (trapped === undefined) trapped = rng.d2d6('2к6 заточения ифрита') >= 8;
        var multiplier = 1;
        if (trapped) multiplier = opts.trapMultiplier !== undefined ? opts.trapMultiplier : rng.d6('к6 множителя заточения');
        var spells = ['special-wind', 'special-inspiration', 'special-shapeshift'].map(function (id) {
            var f = FORMULA_BY_ID[id];
            return { id: f.id, name: f.name, modes: f.modes.map(function (m) { return { cost: m.cost, prep: m.prep, save: m.save }; }) };
        });
        var hoard = null;
        if (opts.withHoard) hoard = ifritHoard({ trapped: trapped, trapMultiplier: multiplier, state: opts.state }, rng);
        return {
            id: 'ifrit',
            trapped: trapped,
            multiplier: multiplier,
            wounds: 9 * multiplier,
            attacks: 6,
            pn: 40 * multiplier,
            innate: { invisibility: false, insanity: true, tension: 0 },
            spells: spells,
            permanentSpells: opts.withLair ? { status: 'referee', count: rng.d6('к6 + 4 постоянных чар') + 4 } : null,
            hoard: hoard,
            source: 'Приложение I. Ифрит'
        };
    }

    function bestiaryNaga(opts, rng) {
        opts = opts || {};
        var side = opts.side;
        if (side === undefined) side = rng.d6('к6 стороны наги') <= 4 ? 'neutral' : 'light';
        var fullWounds = 5;
        var doses = Math.ceil(fullWounds / 2);
        var gem = nagaGem(fullWounds);
        var currentWounds = opts.currentWounds !== undefined ? opts.currentWounds : fullWounds;
        var palace = opts.palace;
        if (palace === undefined) palace = opts.shore ? rng.d2d6('2к6 подводного дворца') >= 11 : false;
        var palaceNaga = 0;
        var palaceHoard = [];
        if (palace) {
            palaceNaga = opts.palaceNaga !== undefined ? opts.palaceNaga : rng.d6('к6 наг во дворце');
            if (!opts.deferTreasure) for (var i = 0; i < palaceNaga; i++) palaceHoard.push(nagaHoard({ state: opts.state }, rng));
        }
        return {
            id: 'naga',
            side: side,
            fullWounds: fullWounds,
            currentWounds: currentWounds,
            poisonDoses: doses,
            poisonNote: 'Дозы считаются от полного предела ранений, не от текущего',
            gem: gem,
            gemNote: 'Стоимость самоцвета не уменьшается от полученных ранений',
            palace: palace,
            palaceNaga: palaceNaga,
            palaceHoard: palaceHoard,
            source: 'Приложение I. Нага'
        };
    }

    function bestiaryHydra(opts) {
        opts = opts || {};
        var count = opts.heads === undefined ? 9 : opts.heads;
        if (!isWholeNumber(count) || count < 1) throw new Error('Число голов должно быть целым положительным');
        var heads = [];
        for (var i = 0; i < count; i++) {
            var central = i === 0;
            heads.push({
                index: i,
                central: central,
                maxWounds: central ? 2 : 1,
                wounds: central ? 2 : 1,
                severed: false,
                cauterized: false,
                regrowsAt: null
            });
        }
        return {
            id: 'hydra',
            heads: heads,
            headCount: count,
            centralHeadIndex: 0,
            attacks: 'по числу голов, один БА на цель',
            morality: 'none',
            note: 'Одно существо; головы не являются отдельными бойцами',
            source: 'Приложение I. Гидра'
        };
    }

    function hydraAttack(headsOnTarget) {
        if (!isWholeNumber(headsOnTarget) || headsOnTarget < 1) throw new Error('Число атакующих голов должно быть положительным');
        var bonus = Math.floor(headsOnTarget / 3);
        var wounds;
        if (headsOnTarget <= 5) wounds = 1;
        else if (headsOnTarget <= 15) wounds = 2;
        else if (headsOnTarget <= 25) wounds = 3;
        else wounds = 3 + Math.ceil((headsOnTarget - 25) / 10);
        return { heads: headsOnTarget, attackBonus: bonus, wounds: wounds };
    }

    function hydraTeeth(state) {
        return state.heads.filter(function (h) { return !h.central && h.severed; }).length * 10;
    }

    function hydraPoisonCheck(strength, roll) {
        if (!isWholeNumber(strength)) throw new Error('Сила должна быть целым числом');
        return { inhaled: roll > strength, strength: strength, roll: roll };
    }

    var ROC_WOUNDS = {
        10: { female: 2, male: 2 }, 20: { female: 3, male: 4 },
        30: { female: 5, male: 6 }, 40: { female: 6, male: 7 },
        50: { female: 8, male: 9 }, 60: { female: 9, male: 11 },
        70: { female: 10, male: 12 }, 80: { female: 12, male: 14 },
        90: { female: 13, male: 16 }, 100: { female: 15, male: 18 }
    };

    function rocStageSize(stage, rng) {
        if (stage === 'newborn') {
            var a;
            do { a = rng.d6('к6 величины новорождённого'); } while (a >= 5);
            return a * 10;
        }
        if (stage === 'fledged') {
            var b;
            do { b = rng.d6('к6 величины оперившегося'); } while (b >= 5);
            return 50 + (b - 1) * 10;
        }
        if (stage === 'grown') {
            var c = rng.d6('к6 величины подросшего');
            return c <= 2 ? 80 : (c <= 4 ? 90 : 100);
        }
        throw new Error('Стадия руха: newborn, fledged или grown');
    }

    function rocWounds(stage, sex, sizePercent) {
        if (stage === 'egg') return 0;
        var row = ROC_WOUNDS[sizePercent];
        if (!row) throw new Error('Нет строки ранений руха для ' + sizePercent + '%');
        if (sex !== 'female' && sex !== 'male') throw new Error('Пол руха: female или male');
        return row[sex];
    }

    function rocSex(rng) {
        return rng.d6('к6 пола руха') <= 2 ? 'male' : 'female';
    }

    function rocChick(stage, rng) {
        var sex = rocSex(rng);
        var sizePercent = rocStageSize(stage, rng);
        return {
            stage: stage,
            sex: sex,
            sizePercent: sizePercent,
            wounds: rocWounds(stage, sex, sizePercent),
            combatant: true,
            canFly: stage === 'grown',
            note: stage === 'newborn' ? 'Не покидает гнездо и не летает' : (stage === 'fledged' ? 'Не удаляется от гнезда далее 6 м и не летает' : 'Может летать после первого полёта')
        };
    }

    function rocEncounter(opts, rng) {
        opts = opts || {};
        var terrain = opts.terrain || 'other';
        var mountain = terrain === 'mountains' || terrain === 'plateau';
        var result = {
            id: 'roc',
            terrain: terrain,
            adults: [],
            eggs: [],
            chicks: [],
            combatants: [],
            treasure: null,
            source: 'Приложение I. Рух'
        };
        if (!mountain) {
            var sex = opts.sex || rocSex(rng);
            result.adults.push({ sex: sex, wounds: rocWounds('adult', sex, 100) });
        } else {
            var roll = rng.d2d6('2к6 встречи с рухом');
            result.roll = roll;
            if (roll <= 7) {
                var s = opts.sex || rocSex(rng);
                result.adults.push({ sex: s, wounds: rocWounds('adult', s, 100) });
            } else if (roll <= 9) {
                result.adults.push({ sex: 'female', wounds: rocWounds('adult', 'female', 100) });
                result.adults.push({ sex: 'male', wounds: rocWounds('adult', 'male', 100) });
                var eggCount = opts.eggs !== undefined ? opts.eggs : rng.d3('к3 яиц');
                for (var e = 0; e < eggCount; e++) result.eggs.push({ stage: 'egg', combatant: false });
            } else if (roll === 10) {
                result.adults.push({ sex: 'female', wounds: rocWounds('adult', 'female', 100) });
                result.adults.push({ sex: 'male', wounds: rocWounds('adult', 'male', 100) });
                if (opts.newborns === undefined) result.pendingNewborns = { min: 1, max: 2, status: 'referee' };
                else for (var n = 0; n < opts.newborns; n++) result.chicks.push(rocChick('newborn', rng));
            } else if (roll === 11) {
                result.adults.push({ sex: 'female', wounds: rocWounds('adult', 'female', 100) });
                result.adults.push({ sex: 'male', wounds: rocWounds('adult', 'male', 100) });
                if (opts.fledged === undefined) result.pendingFledged = { min: 1, max: 2, status: 'referee' };
                else for (var f = 0; f < opts.fledged; f++) result.chicks.push(rocChick('fledged', rng));
            } else {
                if (opts.grown === undefined) result.pendingGrown = { min: 1, max: 2, status: 'referee' };
                else for (var g = 0; g < opts.grown; g++) result.chicks.push(rocChick('grown', rng));
            }
        }
        result.combatants = result.adults.concat(result.chicks);
        return result;
    }

    function rocFirstFlight(opts, rng) {
        opts = opts || {};
        if (opts.stage !== 'grown') return { status: 'not-applicable', note: 'Проверка относится только к подросшему птенцу' };
        if (opts.alreadyFlown) return { status: 'already-flown', firstFlight: false };
        var roll = rng.d2d6('2к6 первого полёта');
        return { status: roll >= 11 ? 'first-flight' : 'no-flight', roll: roll, firstFlight: roll >= 11, once: true };
    }

    function rocNestTreasure(rng) {
        var roll = rng.d2d6('2к6 сокровищ гнезда руха');
        var count = 0;
        if (roll >= 9) count = rng.d2d6('2к6 самоцветов гнезда');
        else if (roll >= 6) count = rng.d6('к6 самоцветов гнезда');
        return {
            roll: roll,
            count: count,
            gems: count ? rollGems(count, rng) : null,
            source: 'Приложение I. Рух. Сокровища'
        };
    }

    function bestiaryGriffin(opts, rng) {
        opts = opts || {};
        var number = opts.total ?? opts.number ?? rng.d3('к3 грифонов');
        var terrain = opts.terrain || 'other';
        var inNest = opts.nest;
        var nestRoll = null;
        if (inNest === undefined) {
            if (terrain === 'forest' || terrain === 'mountains') {
                nestRoll = rng.d2d6('2к6 гнезда грифона');
                inNest = nestRoll >= 7 && nestRoll <= 8;
            } else inNest = false;
        }
        if (inNest && opts.total === undefined) number *= 2;
        var nestLocation = null;
        if (inNest && terrain === 'mountains') {
            var l = rng.d2d6('2к6 расположения гнезда');
            nestLocation = l >= 4 && l <= 5 ? 'mine-entrance' : 'nest';
        }
        var treasure = null;
        if (inNest && opts.withTreasure) {
            var rolls = rng.d6('к6 бросков сокровищ гнезда');
            treasure = [];
            for (var i = 0; i < rolls; i++) treasure.push(rollCache({ state: opts.state }, rng));
        }
        var attackMounted = true;
        var attackOthers = opts.attackOthers !== undefined ? Boolean(opts.attackOthers) : ((opts.mounted || inNest) ? true : rng.d2d6('2к6 нападения грифона') >= 7);
        return {
            id: 'griffin',
            number: number,
            terrain: terrain,
            inNest: inNest,
            nestRoll: nestRoll,
            nestLocation: nestLocation,
            treasureRolls: treasure ? treasure.length : 0,
            treasure: treasure,
            attackMounted: attackMounted,
            attackOthers: attackOthers,
            note: 'Грифоны всегда нападают на конные отряды и на тех, кто не покидает гнездо',
            source: 'Приложение I. Грифон'
        };
    }

    var TENGU_POPULATIONS = { patrol: { min: 1, max: 10 }, city: { min: 40, max: 400 } };

    function bestiaryTengu(opts, rng) {
        opts = opts || {};
        var affiliation = opts.affiliation;
        if (affiliation === undefined) {
            var a = rng.d6('к6 принадлежности тэнгу');
            affiliation = a === 1 ? 'light' : (a <= 5 ? 'neutral' : 'dark');
        }
        var patrol = opts.patrol === undefined ? Object.assign({ status: 'referee' }, TENGU_POPULATIONS.patrol) : opts.patrol;
        return {
            id: 'tengu',
            affiliation: affiliation,
            patrol: patrol,
            city: opts.city || null,
            note: 'Дозор, город и подкрепления — отдельные сущности',
            source: 'Приложение I. Тэнгу'
        };
    }

    function tenguCity(opts, rng) {
        opts = opts || {};
        var roll = opts.roll !== undefined ? opts.roll : rng.d2d6('2к6 города тэнгу');
        var inCity = roll >= 4 && roll <= 5;
        var population = opts.population;
        if (inCity && population === undefined) population = Object.assign({ status: 'referee' }, TENGU_POPULATIONS.city);
        return {
            roll: roll,
            inCity: inCity,
            population: inCity ? population : 0,
            source: 'Приложение I. Тэнгу. Город'
        };
    }

    function tenguReinforcements(opts, rng) {
        opts = opts || {};
        if (opts.groups !== undefined && (!isWholeNumber(opts.groups) || opts.groups < 1 || opts.groups > 6)) throw new Error('Подкрепление тэнгу: от 1 до 6 отрядов.');
        if (opts.cityPopulation !== undefined && (!isWholeNumber(opts.cityPopulation) || opts.cityPopulation < 0)) throw new Error('Неверное население города тэнгу.');
        if (opts.sizes && (!Array.isArray(opts.sizes) || opts.sizes.some(function (size) { return !isWholeNumber(size) || size < 11 || size > 20; }))) throw new Error('В отряде тэнгу должно быть от 11 до 20 участников.');
        var groups = opts.groups !== undefined ? opts.groups : rng.d6('к6 отрядов подкрепления');
        var available = opts.cityPopulation !== undefined ? opts.cityPopulation : null;
        var free = available;
        var out = [];
        var shortfall = 0;
        for (var i = 0; i < groups; i++) {
            var size = opts.sizes && opts.sizes[i] !== undefined ? opts.sizes[i] : { status: 'referee', min: 11, max: 20 };
            var count = isWholeNumber(size) ? size : null;
            if (count === null) {
                out.push({ group: i + 1, arrivalMinutes: 3 * (i + 1), size: size, drawnFromCity: available !== null, shortfall: 0 });
                continue;
            }
            var actual = count;
            if (free !== null) {
                actual = Math.min(count, free);
                free -= actual;
                shortfall += count - actual;
            }
            out.push({ group: i + 1, arrivalMinutes: 3 * (i + 1), size: count, actual: actual, drawnFromCity: available !== null, shortfall: count - actual });
        }
        return {
            groups: out,
            totalGroups: groups,
            cityPopulation: available,
            remainingCityPopulation: free,
            shortfall: shortfall,
            source: 'Приложение I. Тэнгу. Подкрепления'
        };
    }

    function willOWispDisposition(opts, rng) {
        opts = opts || {};
        var roll = opts.roll !== undefined ? opts.roll : rng.d6('к6 нрава огонька');
        return { roll: roll, disposition: roll <= 4 ? 'malevolent' : 'benevolent', source: 'Приложение I. Блуждающий огонёк' };
    }

    function willOWispCharm(opts, rng) {
        opts = opts || {};
        var humans = opts.humans === undefined ? 0 : opts.humans;
        var saves = [];
        for (var i = 0; i < humans; i++) {
            var first = opts.saves && opts.saves[i] !== undefined ? opts.saves[i] : rng.d2d6('2к6 спасброска от зова');
            var success = first >= 7;
            var minutes = success ? rng.d6('к6 минут оцепенения') : null;
            var second = success ? null : (opts.secondSaves && opts.secondSaves[i] !== undefined ? opts.secondSaves[i] : rng.d2d6('2к6 спасброска у трясины'));
            saves.push({
                human: i + 1,
                first: first,
                success: success,
                minutes: minutes,
                follows: !success,
                second: second,
                rescuedBySecond: second !== null && second !== undefined ? second >= 7 : null
            });
        }
        return {
            disposition: opts.disposition || null,
            humans: humans,
            saves: saves,
            rescueWindowMinutes: 4,
            note: 'Спасение: Рассеивание магии, догнать или удержать; после четырёх минут неспасённые погибают',
            source: 'Приложение I. Блуждающий огонёк. Зов в топь'
        };
    }

    var SEA_SERPENT_SIZES = {
        small: { min: 5, max: 6, name: 'малый' },
        common: { min: 9, max: 11, name: 'обычный' },
        giant: { min: 12, max: 14, name: 'исполинский' }
    };

    function bestiarySeaSerpent(opts, rng) {
        opts = opts || {};
        var size = opts.size || null;
        if (!size && opts.encounterResult) {
            if (opts.encounterResult === 'sea-serpent-small') size = 'small';
            else if (opts.encounterResult === 'sea-serpent-common') size = 'common';
            else if (opts.encounterResult === 'sea-serpent-giant') size = 'giant';
        }
        var roll = null;
        if (!size && opts.marine) {
            roll = rng.d6('к6 величины морского змея');
            size = roll <= 2 ? 'small' : (roll <= 4 ? 'common' : 'giant');
        }
        var affiliation = opts.affiliation;
        if (affiliation === undefined) affiliation = rng.d6('к6 принадлежности морского змея') <= 4 ? 'neutral' : 'dark';
        var info = size ? SEA_SERPENT_SIZES[size] : null;
        return {
            id: 'sea-serpent',
            size: size,
            sizeName: info ? info.name : null,
            wounds: info ? { min: info.min, max: info.max } : { status: 'referee', note: 'Величина не определена; таблица применяется при встрече в море' },
            sizeRoll: roll,
            affiliation: affiliation,
            length: opts.length !== undefined ? opts.length : { status: 'referee' },
            biteSave: 9,
            note: 'Если таблица встречи задала малого/обычного/исполинского змея, величина не перебрасывается',
            source: 'Приложение I. Морской змей'
        };
    }

    var LYCANTHROPE_FORMS = {
        human: { wounds: 'traits', attacks: 'equipment', speed: { ground: [12, 24] } },
        wolf: { wounds: { min: 1, max: 2 }, attacks: '1 (укус)', speed: { ground: [18, 36] } },
        bear: { wounds: 6, attacks: '2 (лапа и укус)', speed: { ground: [18, 36] } },
        lion: { wounds: 4, attacks: '3 (укус и два когтя)', speed: { ground: [18, 36] } }
    };

    function bestiaryLycanthrope(opts) {
        opts = opts || {};
        var form = opts.form || null;
        if (!form) {
            return {
                status: 'needs-form',
                forms: Object.keys(LYCANTHROPE_FORMS),
                note: 'Облик не указан; книга не даёт таблицы случайного выбора. Конкретный облик задаёт Рефери или таблица встречи.',
                source: 'Приложение I. Ликантроп'
            };
        }
        var stats = LYCANTHROPE_FORMS[form];
        if (!stats) throw new Error('Неизвестный облик ликантропа: ' + form);
        var damage = 'half';
        if (opts.silver || opts.crafted) damage = 'full';
        else if (opts.magic) damage = 'normal';
        return {
            id: 'lycanthrope',
            form: form,
            wounds: stats.wounds,
            attacks: stats.attacks,
            speed: stats.speed,
            ordinaryWeaponDamage: damage,
            silverOrCraftedDamage: 'full',
            magicDamage: 'normal',
            amuletSave: 8,
            trueNameRangeMeters: 3,
            note: 'Обычное оружие наносит половину ранений; серебро и особые наконечники — полные; магия по описанию',
            source: 'Приложение I. Ликантроп'
        };
    }

    function lycanthropeAmulet(roll) {
        return { roll: roll, retreats: roll <= 8, stops: roll >= 9 };
    }

    var UNICORN_VARIANTS = {
        goat: { wounds: 2, attacks: '1 (рог)', speed: { ground: [30, 60] }, name: 'козлоподобный' },
        horse: { wounds: 5, attacks: '3 (рог, два копыта)', speed: { ground: [60, 120] }, name: 'конеподобный' },
        ktesias: { wounds: 6, attacks: '2 (рог, топтание)', speed: { ground: [30, 60] }, name: 'Ктесия' },
        oryx: { wounds: 3, attacks: '1 (рог)', speed: { ground: [45, 90] }, name: 'орикс' }
    };

    function bestiaryUnicorn(opts) {
        opts = opts || {};
        var variant = opts.variant || 'horse';
        if (UNICORN_VARIANTS[variant] === undefined) throw new Error('Неизвестный вид единорога: ' + variant);
        var info = UNICORN_VARIANTS[variant];
        return {
            id: 'unicorn-' + variant,
            variant: variant,
            name: info.name,
            wounds: info.wounds,
            attacks: info.attacks,
            speed: info.speed,
            capture: 'Только человеческая девственница может завоевать доверие; скорость рядом с ней вдвое меньше',
            alicorn: 'Рог обезвреживает обычный и магический яд и снимает «Агонию»; ранения сохраняются',
            note: 'По умолчанию используется конеподобный единорог; известный вид не перевыбирается',
            source: 'Приложение I. Единорог'
        };
    }

    var OGRE_POPULATIONS = { outside: { min: 1, max: 4 }, lair: { min: 11, max: 20 } };

    function bestiaryOgre(opts, rng) {
        opts = opts || {};
        var location = opts.location || (encounterPopulationInLair(opts) ? 'lair' : 'wild');
        var number = opts.number;
        if (number === undefined) {
            number = Object.assign({ status: 'referee' }, OGRE_POPULATIONS[location === 'lair' ? 'lair' : 'outside']);
        }
        var females = opts.females !== undefined ? opts.females : (location === 'lair' ? { status: 'referee', min: 1, max: 10 } : 0);
        var treasureRoll = opts.treasureRoll !== undefined ? opts.treasureRoll : rng.d2d6('2к6 добычи огра');
        var money = treasureRoll >= 11 ? { status: 'referee', min: 1, max: 10, note: 'бронзовые монеты' } : { status: 'none' };
        return {
            id: 'ogre',
            location: location,
            number: number,
            females: females,
            treasureRoll: treasureRoll,
            money: money,
            note: 'Самки на пятую часть мельче и сообразительнее, боевые показатели те же',
            source: 'Приложение I. Огр'
        };
    }

    function bestiaryTrau(opts, rng) {
        opts = opts || {};
        var count = opts.count === undefined ? rng.d3('к3 трау') : opts.count;
        var group = [];
        for (var i = 0; i < count; i++) {
            group.push(i < 2 ? { type: 'adult', wounds: 12 } : { type: 'child', wounds: 9, note: 'на четверть мельче взрослого' });
        }
        var treasureRoll = opts.treasureRoll !== undefined ? opts.treasureRoll : rng.d2d6('2к6 добычи трау');
        return {
            id: 'trau',
            count: count,
            group: group,
            treasureRoll: treasureRoll,
            treasure: treasureRoll >= 11 ? { status: 'referee', count: { min: 1, max: 3 }, kind: 'gems' } : { status: 'none' },
            note: 'Трау могут нести королевское серебро',
            source: 'Приложение I. Трау'
        };
    }

    function bestiaryChangeling(opts, rng) {
        opts = opts || {};
        var monthly = opts.monthlyRoll !== undefined ? opts.monthlyRoll : rng.d2d6('2к6 ежемесячного нападения');
        var exposure = opts.exposureRoll !== undefined ? opts.exposureRoll : rng.d2d6('2к6 разоблачения');
        return {
            id: 'changeling',
            attackBonus: 1,
            armedAttackBonus: 2,
            monthlyRoll: monthly,
            attacksThisMonth: monthly >= 11,
            exposureRoll: exposure,
            exposed: exposure >= 9,
            note: 'На 9+ подменыш исчезает, иначе нападает на весь отряд; одна попытка на отряд',
            source: 'Приложение I. Подменыш'
        };
    }

    function vampireCharm(roll) {
        return { roll: roll, charmed: roll < 10, note: 'Спасбросок жертвы против Чар стоимостью 10' };
    }

    function vampireRepel(means, roll) {
        var threshold = means === 'cross' ? 7 : 6;
        if (['silver', 'garlic', 'cross'].indexOf(means) < 0) throw new Error('Средство: silver, garlic или cross');
        return { means: means, threshold: threshold, roll: roll, retreats: roll < threshold, note: 'При провале вампир не атакует предъявившего до конца раунда' };
    }

    var VAMPIRE_FORMS = {
        human: { speed: { ground: [12, 24] }, abilities: [] },
        mist: { speed: { ground: [3, 6] }, abilities: ['проходит сквозь двери, не защищённые от вампиров'] },
        wolf: { speed: { ground: [18, 36] }, abilities: ['сражается как волк-оборотень'] },
        cat: { speed: { ground: [9, 18] }, abilities: ['бесшумное передвижение'] },
        rat: { speed: { ground: [6, 12] }, abilities: ['возможности обычной крысы'] },
        owl: { speed: { fly: [24, 48] }, abilities: ['полёт'] },
        fly: { speed: { fly: [3, 6] }, abilities: ['полёт'] }
    };

    function vampireForm(form) {
        if (!VAMPIRE_FORMS[form]) throw new Error('Неизвестный облик вампира: ' + form);
        return { form: form, speed: VAMPIRE_FORMS[form].speed, abilities: VAMPIRE_FORMS[form].abilities.slice() };
    }

    function basiliskTouch(roll) {
        return { roll: roll, saved: roll >= 13, note: 'Спасбросок против Чар стоимостью 13; при провале смерть' };
    }

    function sphinxHeadSex(roll) {
        return { roll: roll, sex: roll <= 2 ? 'male' : 'female' };
    }

    function sphinxBeastHead(roll) {
        return { roll: roll, head: roll <= 3 ? 'ram' : 'hawk' };
    }

    function sphinxRiddle(opts) {
        opts = opts || {};
        if (opts.int === undefined || opts.roll === undefined) throw new Error('Для загадки нужны Ум и результат 2к6');
        var penalty = opts.spellcaster ? 2 : 0;
        return {
            roll: opts.roll,
            int: opts.int,
            spellcasterPenalty: penalty,
            effective: opts.roll - penalty,
            solved: opts.roll - penalty <= opts.int,
            note: 'Если результат не превышает Ума отгадчика, сфинкс погибает; иначе отгадчик гибнет'
        };
    }

    function chimeraBreath(roll) {
        return { roll: roll, breathes: roll <= 3, cooldownRounds: 2 };
    }

    function hydraSpawn(count) {
        var out = [];
        for (var i = 0; i < count; i++) {
            out.push({
                index: i,
                wounds: 2,
                immobilized: false,
                attacks: '1 (меч)',
                note: 'При двух ранениях обездвижен, но продолжает атаковать в пределах 1,5 м'
            });
        }
        return {
            count: count,
            skeletons: out,
            destruction: ['полное погружение в воду', 'Чары «Дождь»', 'гибель создателя', 'уничтожение цели', 'удаление цели далее 60 м без видимости'],
            source: 'Приложение I. Дети гидры'
        };
    }

    var ELEMENTAL_INFO = {
        salamander: { name: 'Саламандра', element: 'fire', size: 'small', cost: 5, wounds: 3, attacks: '2 (прикосновения)', speed: { ground: [18, 36] } },
        'magma-lizard': { name: 'Магмовый ящер', element: 'fire', size: 'large', cost: 10, wounds: 6, attacks: 'жаром', speed: { ground: [24, 48] } },
        sylph: { name: 'Сильф', element: 'air', size: 'small', cost: 5, wounds: 3, attacks: '2 (удары воздухом)', speed: { fly: [36, 72] } },
        thunderbird: { name: 'Громовая птица', element: 'air', size: 'large', cost: 10, wounds: 6, attacks: 'бурей', speed: { fly: [36, 72] } },
        undine: { name: 'Ундина', element: 'water', size: 'small', cost: 5, wounds: 3, attacks: '2 (удары)', speed: { ground: [12, 24], swim: [12, 24] } },
        'kin-mymidon': { name: 'Кин-мирмид', element: 'water', size: 'large', cost: 10, wounds: 6, attacks: 'водой в радиусе 6 м', speed: { ground: [15, 30], swim: [15, 30] } },
        gnome: { name: 'Гном', element: 'earth', size: 'small', cost: 5, wounds: 3, attacks: '2', speed: { ground: [9, 18] }, note: '9 ранений и 15/30 в облике огра' },
        'son-of-gaia': { name: 'Сын Геи', element: 'earth', size: 'large', cost: 10, wounds: 12, attacks: 'сотрясением земли в радиусе 3 м', speed: { ground: [18, 36] } },
        etetraum: { name: 'Этетраум', element: 'astral', size: 'small', cost: 5, wounds: '3–4', attacks: 'искажением эфира', speed: { ground: [15, 30] } },
        'astral-well': { name: 'Астральный колодец', element: 'astral', size: 'large', cost: 20, wounds: 'бестелесен', attacks: 'переносом в Астрал', speed: { ground: [6, 12] } }
    };

    function elementalInfo(id) {
        if (!ELEMENTAL_INFO[id]) throw new Error('Неизвестный стихийный дух: ' + id);
        var info = ELEMENTAL_INFO[id];
        return Object.assign({ id: id, source: 'Приложение I. Стихийные духи' }, info);
    }

    function elementalSummonMultiplier(casterSide, spiritElement) {
        var light = ['fire', 'air'];
        var dark = ['water', 'earth'];
        var caster = casterSide;
        var spirit = spiritElement;
        if (caster === 'neutral' && spirit === 'astral') return { multiplier: 1, loss: '2–5 (2к6)' };
        if (caster === 'light' && light.indexOf(spirit) >= 0) return { multiplier: 1, loss: '2–5 (2к6)' };
        if (caster === 'dark' && dark.indexOf(spirit) >= 0) return { multiplier: 1, loss: '2–5 (2к6)' };
        if ((caster === 'light' && dark.indexOf(spirit) >= 0) || (caster === 'dark' && light.indexOf(spirit) >= 0)) return { multiplier: 4, loss: '2–8 (2к6)' };
        return { multiplier: 2, loss: '1–3 (к6)' };
    }

    function aitvarasService(rng) {
        var daily = rng.d6('к6 серебряных в день');
        var monthlyRoll = rng.d2d6('2к6 месячного дара');
        var monthly = null;
        if (monthlyRoll >= 4 && monthlyRoll <= 5) {
            var kindRoll = rng.d6('к6 вида месячного дара');
            if (kindRoll <= 2) monthly = { kind: 'gem', count: rng.d6('к6 самоцветов') };
            else monthly = { kind: 'jewelry', count: rng.d6('к6 украшений') };
        }
        return { dailySilver: daily, monthlyRoll: monthlyRoll, monthly: monthly, source: 'Приложение I. Айтварас' };
    }

    var LESHY_FORMS = [
        { size: 'child-or-human', attacks: 2, speed: { ground: [12, 24] } },
        { size: 'ogre', attacks: 4, speed: { ground: [15, 30] } },
        { size: 'cyclops', attacks: 8, speed: { ground: [21, 42] } },
        { size: 'tall-tree', attacks: 12, speed: { ground: [24, 48] } }
    ];

    function leshyForm(size) {
        var row = LESHY_FORMS.filter(function (f) { return f.size === size; })[0];
        if (!row) throw new Error('Неизвестный размер лешего: ' + size);
        return { size: row.size, attacks: row.attacks, speed: row.speed, note: 'Смена облика не меняет предел ранений и не даёт атак в текущем раунде' };
    }

    // >>> II.4B FAE PEOPLES AND MAGIC >>>
    // Приложение I, «Народы фэйри», и Приложение II, «Песни и руны фэйри».
    // Только данные и чистые процедуры; публичный UI читает их через PSIU316.

    var FAE_SONG_DATA = [
        { id: 'song-shield', name: 'Песня Щита', cost: 1, prep: 1, save: '6+', range: 'на себя', area: null, duration: '8 раундов', special: ['+1 к БЗ против физических атак, даже без доспеха'] },
        { id: 'song-sword', name: 'Песня Меча', cost: 1, prep: 1, save: '6+', range: 'на себя', area: null, duration: '6 раундов', special: ['+1 к БА любым мечом'] },
        { id: 'song-horse', name: 'Песня Коня', cost: 1, prep: 1, save: '6+', range: 'на своего скакуна', area: null, duration: '4 раунда', special: ['скорость лошади удваивается', '+1 к БА и +1 к БЗ, если есть право на БЗ', 'обычная лошадь — один раз за 24 часа, конь фэйри — трижды', 'ограничения Усталости и Нагрузки сохраняются'] },
        { id: 'song-arrow', name: 'Песня Стрелы', cost: 1, prep: 1, save: '6+', range: 'одна собственная стрела', area: null, duration: 'до выстрела', special: ['человеческая стрела +1, стрела фэйри +2, зачарованная +3', 'для Эльфийской стрелы прибавка к броску силы попадания'] },
        { id: 'song-forest', name: 'Песня Леса', cost: 2, prep: 1, save: '6+', range: 'на себя', area: null, duration: '12 часов', special: ['бесшумное движение по лесу', 'невидимость, пока исполнитель в лесу и не атакован', 'прекращается при атаке или получении атаки'] },
        { id: 'song-path', name: 'Песня Пути', cost: 3, prep: 1, save: '7+', range: 'на себя', area: null, duration: '1 день или ночь', special: ['стратегическое расстояние за день утраивается', 'для народа фэйри — за ночь', 'тактическая скорость не меняется'] },
        { id: 'song-wind', name: 'Песня Ветра', cost: 3, prep: 1, save: '7+', range: '36 м', area: null, duration: 'как у Ветра', special: ['действует как Чары Ветра со стоимостью и спасброском Песни', 'поддержание парусов — 1 Напряжение за час'] },
        { id: 'song-shapes', name: 'Песня Обликов', cost: 3, prep: 1, save: '7+', range: 'на себя', area: null, duration: '10 минут', special: ['как Смена облика, но повторные превращения без дополнительного Напряжения', 'превращение — минута, между началами не менее двух минут', 'при ранении в изменённом облике спасбросок 7+', 'добровольное возвращение — минута; по окончании обязательное'] },
        { id: 'song-air', name: 'Песня Воздуха', cost: 3, prep: 1, save: '7+', range: 'в пределах слышимости', area: null, duration: '4 минуты', special: ['разговор с хищными птицами', 'призыв до трёх орлов', 'длительность с прибытия птиц', 'орлы принимают не более одного опасного поручения за сутки'] },
        { id: 'song-darkness', name: 'Песня Тьмы', cost: 4, prep: 2, save: '7+', range: null, area: 'радиус 6 м вокруг исполнителя', duration: '4 минуты', special: ['темнота, подобная ночной', 'источники света и ночное зрение действуют обычным образом'] },
        { id: 'song-desire', name: 'Песня Желания', cost: 5, prep: 2, save: '7+', range: '36 м', area: null, duration: 'до выполнения или снятия', special: ['как Желание, цель получает +1 к спасброску', 'неразумное существо можно принудить к самоубийству'] },
        { id: 'song-vengeance', name: 'Песня Мести', cost: 5, prep: 2, save: '7+', range: 'на себя или разумного добровольца', area: null, duration: 'до гибели мстителя или врага', special: ['магически скрепляет обоснованную клятву мести', 'против названного врага две базовые атаки за раунд', '−1 к физическому БЗ', 'клятва не поддаётся рассеиванию', 'человек-мститель на 1–2 (к6) возвращается злобным призраком'] },
        { id: 'song-fire', name: 'Песня Огня', cost: 6, prep: 5, save: '8+', range: null, area: 'полоса 3 × 18 м', duration: 'мгновенно', special: ['одно ранение всем в области, успешный спасбросок отменяет', 'драконы, стихийные духи, джинны и ифриты невосприимчивы', 'дождь и метель гасят пламя'] },
        { id: 'song-battle', name: 'Песня Битвы', cost: 6, prep: 5, save: '8+', range: 'на себя', area: null, duration: 'пока исполнитель сражается', special: ['+1 к БА и проверкам силы, равновесия и проворства', 'в следующем раунде нужно атаковать', 'раунд без атаки прекращает Песню', 'пока действует, другая магия невозможна'] },
        { id: 'song-storm', name: 'Песня Бури', cost: 6, prep: 5, save: '8+', range: '18 м', area: 'участок 6 × 6 м', duration: '3 раунда', special: ['одновременно Дождь и Ветер', 'каждый раунд к6 за каждое существо: на 1 молния, провал спасброска — гибель', 'все спасброски 8+', 'исполнитель также подвержен воздействию'] },
        { id: 'song-dead', name: 'Песня Мёртвых', cost: 6, prep: 5, save: '8+', range: null, area: null, duration: 'три вопроса', special: ['как Некромантия, но дух не может напасть на исполнителя'] },
        { id: 'song-corpse', name: 'Песня Трупа', cost: 7, prep: 5, save: '8+', range: 'рядом с собой', area: null, duration: 'до победы или поражения духа', special: ['призывает астральный труп против указанного врага'] },
        { id: 'song-omen', name: 'Песня Зловещего знамения', cost: 8, prep: 10, save: null, range: 'враг или вор в прямой видимости', area: null, duration: 'до снятия', special: ['без спасброска', 'проклятие: одно ранение в сутки, ежедневная опасная встреча или несчастье сравнимой тяжести', 'при сотворении определяют осуществимое условие освобождения', 'записывают личный Предел Напряжения исполнителя', 'снять может только другой исполнитель с большим личным пределом', 'жертва не может снять собственной магией'] },
        { id: 'song-small-lords', name: 'Песня Малых владык', cost: 8, prep: 10, save: '8+', range: 'рядом с собой', area: null, duration: '6 раундов', special: ['только ночью', 'призывает одного альва для помощи или боя'] },
        { id: 'song-eternity', name: 'Песня Вечности', cost: 10, prep: 10, save: '9+', range: null, area: 'радиус 9 м вокруг исполнителя', duration: null, special: ['доступна только феям', 'не чаще одного раза за 24 местных часа', 'выбирают одно из трёх воздействий: защита от старения, призыв Иномирья, изменение возраста на сто лет', 'защита от старения 24 часа; путник должен быть в области перед переходом', 'взрослый человек погибает при изменении возраста более чем на 60 лет', 'долгоживущие народы невосприимчивы; нижняя граница — новорождённый'] }
    ];

    var FAE_RUNE_DATA = [
        { id: 'rune-passage', name: 'Руна Перехода', cost: 2, prep: 1, save: '6+', range: 'узор на месте перехода', area: null, duration: '28 суток мира смертных', special: ['открывает путь между Иномирьем и миром смертных', 'в Иномирье срок около 66 секунд', 'возобновляют повторным сотворением в первый день месяца', 'новый срок отсчитывают с завершения подготовки', 'другой переход создают в новом подходящем месте'] },
        { id: 'rune-paralysis', name: 'Руна Паралича', cost: 2, prep: 1, save: '6+', range: '18 м', area: null, duration: '10 раундов', special: ['при провале цель полностью парализована', 'атаки попадают автоматически, но не критически', 'обычные доспех и щит не дают БЗ', 'магическая защита действует по описанию'] },
        { id: 'rune-sea', name: 'Руна Моря', cost: 2, prep: 1, save: '6+', range: 'одно судно', area: null, duration: 'один дневной морской переход', special: ['скорость судна удваивается', 'случайная встреча только при двух единицах на 2к6', 'не распространяется на суда фэйри и подготовленные события'] },
        { id: 'rune-glamour', name: 'Руна Заворожения', cost: 3, prep: 1, save: '7+', range: null, area: 'радиус 6 м вокруг исполнителя', duration: '6 раундов', special: ['как Заворожение, но поражает всех противников в области'] },
        { id: 'rune-foresight', name: 'Руна Прозрения', cost: 3, prep: 1, save: '7+', range: 'на себя', area: null, duration: '5 раундов', special: ['+1 к БА и физическому БЗ, даже без доспеха'] },
        { id: 'rune-mirage', name: 'Руна Миража', cost: 3, prep: 1, save: '7+', range: '18 м', area: null, duration: '1 день', special: ['неодушевлённый предмет выглядит как другой неживой предмет', 'свойства не меняются', 'успешный спасбросок распознаёт иллюзию, но не истинный облик', 'при постоянном зачаровании скрывает сооружения или их части'] },
        { id: 'rune-traps', name: 'Руна Ловушек', cost: 3, prep: 1, save: '7+', range: 'касание или радиус 9 м', area: null, duration: null, special: ['скрытие: ловушка необнаружима без магии до первого срабатывания', 'после повторного взведения Руну возобновляют', 'раскрытие: все ловушки в 9 м, снятие маскировки и немедленное срабатывание', 'постоянный оберег: обычные ловушки обнаруживаются автоматически, магические — на 7+'] },
        { id: 'rune-treasure', name: 'Руна Сокровищ', cost: 3, prep: 1, save: '7+', range: 'узор на кладе', area: null, duration: '3 месяца', special: ['скрывает клад и проклинает похитителей', 'без магии клад находят на 1 (к6) при первом самостоятельном осмотре', 'вор получает одно ранение в сутки до возврата вещей или снятия проклятия', 'каждую неделю на 1 (к6) оставшаяся добыча возвращается к кладу', 'проклятие сохраняется после окончания Руны'] },
        { id: 'rune-smith', name: 'Руна Кузнеца', cost: 4, prep: 2, save: '7+', range: 'касание предмета из цветного металла', area: null, duration: '24 часа или постоянно', special: ['оружие +1 к БА либо доспех или щит +1 к спасброскам против Чар', 'постоянная Руна — основа для других Рун на оружии'] },
        { id: 'rune-blade', name: 'Руна Клинка', cost: 4, prep: 2, save: '7+', range: 'касание железного или стального оружия либо доспеха', area: null, duration: '24 часа или постоянно', special: ['как Руна Кузнеца, но для чёрных металлов', 'доступна исполнителям, способным работать с железом'] },
        { id: 'rune-might', name: 'Руна Мощи', cost: 5, prep: 2, save: '7+', range: 'на себя', area: null, duration: '10 минут', special: ['удваивает Силу, позволяя превысить естественный предел Черты', 'категория Силы и Вместимость пересчитываются', 'предел ранений не меняется', 'ограничения объёма, размеров и способа переноски сохраняются'] },
        { id: 'rune-bloodsight', name: 'Руна Кровавого зрения', cost: 6, prep: 5, save: '8+', range: 'доброволец в пределах 6 м', area: null, duration: '6 раундов', special: ['две базовые атаки за раунд с +1 к БА каждой и −1 к физическому БЗ', 'цель может прекратить Руну основным действием', 'при любом прекращении к6: 1 — смерть от изнеможения, 2–6 — потеря сознания на 24 часа', 'повтор не ранее 24 часов после окончания, когда цель в сознании и Отдохнувшая'] },
        { id: 'rune-quick-return', name: 'Руна Скорого возвращения', cost: 6, prep: 5, save: '8+', range: 'на себя', area: null, duration: 'мгновенно', special: ['возвращает в заранее выбранное родное место из любой точки, включая другой мир', 'привязка — восемь часов полноценного отдыха в безопасном месте', 'прибытие в ближайшую свободную точку; если её нет, перенос не происходит', 'переносится только снаряжение в пределах вместимости; других существ нельзя', 'зачарованный предмет использует привязку носителя', 'правила старения при возвращении из Иномирья сохраняются'] },
        { id: 'rune-astral-night', name: 'Руна Астральной ночи', cost: 6, prep: 5, save: '8+', range: '15 м', area: 'участок 3 × 3 м', duration: '1 раунд', special: ['все существа в области делают спасбросок', 'провал — гибель, успех — на 1 (к6) временное Безумие', 'уроженцы Иномирья, астральные трупы и духи невосприимчивы'] },
        { id: 'rune-foreknowledge', name: 'Руна Предвидения', cost: 6, prep: 5, save: '8+', range: 'касание или на себя', area: null, duration: 'один ответ или один учебный день', special: ['действует как Знание', 'вместо ответа засчитывает день полноценного обучения за два', 'на каждый учебный день нужно новое сотворение', 'не ускоряет Черты, физическое восстановление, отдых и изготовление предметов'] },
        { id: 'rune-changeling', name: 'Руна Подменыша', cost: 7, prep: 5, save: '8+', range: null, area: null, duration: 'постоянно', special: ['создаёт подменыша изменением облика старого сородича или обрядом с пленником', 'заменить можно только человеческого ребёнка, не посвящённого высшей силе', 'вероятность найти ребёнка — 1 (к6) за месяц на расстоянии к6 гексов', 'создание, подмена и возвращение — за одну ночь', 'застигнутые или опоздавшие не повторяют попытку с тем же ребёнком'] },
        { id: 'rune-tomorrow', name: 'Руна Завтрашнего дня', cost: 8, prep: 10, save: '8+', range: '18 м', area: 'участок 6 × 6 м', duration: 'туман 2 раунда, сон 24 часа', special: ['все существа, кроме фэйри, при первом попадании в туман делают спасбросок', 'провал — непробудный сон на 24 местных часа', 'успех — −1 к БА на к6 раундов', 'во втором раунде бодрствующие, уже сделавшие спасбросок, повторяют его', 'штрафы не складываются; разбудить досрочно можно только снятием магии'] },
        { id: 'rune-invulnerability', name: 'Руна Неуязвимости', cost: 9, prep: 10, save: '9+', range: null, area: 'радиус 36 м вокруг исполнителя или постоянного узора', duration: '20 раундов', special: ['союзные дварфы в области не сдаются и не проверяют Мораль'] },
        { id: 'rune-astral-lord', name: 'Руна Астрального владыки', cost: 10, prep: 10, save: '9+', range: 'рядом с собой', area: null, duration: '6 раундов', special: ['как Песня Малых владык, но призывает трёх альвов'] },
        { id: 'rune-death', name: 'Руна Смерти', cost: 13, prep: 20, save: '10+', range: null, area: 'радиус 15 м вокруг исполнителя', duration: 'мгновенно', special: ['все живые существа в области, включая исполнителя, делают спасбросок', 'провал — гибель', 'исполнитель получает +1 к спасброску', 'существа, лишённые жизненной силы, невосприимчивы'] }
    ];

    function faeCatalogBuild(rows, kind) {
        return rows.map(function (row, index) {
            return Object.assign({}, row, { kind: kind, order: index + 1, special: (row.special || []).slice() });
        });
    }

    var FAE_SONGS = faeCatalogBuild(FAE_SONG_DATA, 'song');
    var FAE_RUNES = faeCatalogBuild(FAE_RUNE_DATA, 'rune');
    var FAE_BY_ID = {};
    FAE_SONGS.concat(FAE_RUNES).forEach(function (entry) {
        if (FAE_BY_ID[entry.id]) throw new Error('Повторная формула фэйри: ' + entry.id);
        FAE_BY_ID[entry.id] = entry;
    });

    var FAE_SEQUENCES = {
        dwarf: {
            songs: ['song-shield', 'song-sword', 'song-arrow', 'song-path', 'song-shapes', 'song-darkness', 'song-vengeance', 'song-fire', 'song-battle', 'song-omen'],
            runes: ['rune-passage', 'rune-paralysis', 'rune-sea', 'rune-mirage', 'rune-traps', 'rune-treasure', 'rune-smith', 'rune-blade', 'rune-might', 'rune-bloodsight', 'rune-quick-return', 'rune-astral-night', 'rune-foreknowledge', 'rune-tomorrow', 'rune-invulnerability', 'rune-death']
        },
        troll: {
            songs: ['song-sword', 'song-forest', 'song-path', 'song-wind', 'song-air', 'song-darkness', 'song-desire', 'song-vengeance', 'song-battle', 'song-storm', 'song-omen'],
            runes: ['rune-passage', 'rune-glamour', 'rune-foresight', 'rune-might', 'rune-foreknowledge', 'rune-death']
        },
        elf: {
            songs: ['song-shield', 'song-sword', 'song-horse', 'song-arrow', 'song-forest', 'song-wind', 'song-shapes', 'song-air', 'song-darkness', 'song-desire', 'song-vengeance', 'song-fire', 'song-battle', 'song-storm', 'song-dead', 'song-corpse', 'song-omen', 'song-small-lords'],
            runes: ['rune-passage', 'rune-sea', 'rune-glamour', 'rune-foresight', 'rune-mirage', 'rune-traps', 'rune-smith', 'rune-bloodsight', 'rune-astral-night', 'rune-foreknowledge', 'rune-changeling', 'rune-tomorrow', 'rune-invulnerability', 'rune-astral-lord', 'rune-death']
        },
        fairy: {
            songs: ['song-horse', 'song-arrow', 'song-forest', 'song-shapes', 'song-air', 'song-darkness', 'song-desire', 'song-vengeance', 'song-fire', 'song-corpse', 'song-omen', 'song-small-lords', 'song-eternity'],
            runes: ['rune-passage', 'rune-paralysis', 'rune-glamour', 'rune-foresight', 'rune-mirage', 'rune-traps', 'rune-quick-return', 'rune-foreknowledge', 'rune-changeling']
        },
        goblin: { songs: [], runes: [] }
    };

    var FAE_CASTES = {
        'dwarf-rune-master': { people: 'dwarf', pn: 12, songs: 2, runes: 3, equipment: ['enchanted-armor'] },
        'dwarf-rune-lord': { people: 'dwarf', pn: 18, songs: 6, runes: 8, equipment: ['enchanted-armor', 'enchanted-weapon'] },
        'dwarf-king': { people: 'dwarf', pn: 24, songs: 10, runes: 16, equipment: ['enchanted-armor', 'enchanted-weapon'] },
        'troll-lord': { people: 'troll', pn: 18, tracks: true },
        'troll-king': { people: 'troll', pn: 24, refereeRepertoire: true, maxSongs: 11, maxRunes: 6 },
        'elf-hunting-mage': { people: 'elf', pn: 12, tracks: true },
        'elf-noble-hunting-mage': { people: 'elf', pn: 18, songs: 4, runes: 3 },
        'elf-raiding-mage': { people: 'elf', pn: 18, songs: 6, runes: 4 },
        'elf-prince': { people: 'elf', pn: 24, songs: 9, runes: 6, humanCommonMax: 6 },
        'elf-master': { people: 'elf', pn: 24, songs: 12, runes: 8, humanCommonMax: 6, extraMagicItems: 2 }
    };

    var FAE_TRACKS = {
        'troll-lord': [
            { id: 'song-sword-run', label: 'Песня Меча и первые три Руны', songs: ['song-sword'], runes: ['rune-passage', 'rune-glamour', 'rune-foresight'] },
            { id: 'four-songs-passage', label: 'Первые четыре Песни и Руна Перехода', songs: ['song-sword', 'song-forest', 'song-path', 'song-wind'], runes: ['rune-passage'] }
        ],
        'elf-hunting-mage': [
            { id: 'first-song-three-runes', label: 'Первая Песня и первые три Руны', songs: ['song-shield'], runes: ['rune-passage', 'rune-sea', 'rune-glamour'] },
            { id: 'four-songs-first-rune', label: 'Первые четыре Песни и первая Руна', songs: ['song-shield', 'song-sword', 'song-horse', 'song-arrow'], runes: ['rune-passage'] }
        ]
    };

    function faeSequences(people) {
        if (!FAE_SEQUENCES[people]) throw new Error('Неизвестный народ фэйри: ' + people);
        return {
            songs: FAE_SEQUENCES[people].songs.slice(),
            runes: FAE_SEQUENCES[people].runes.slice()
        };
    }

    function faeCatalog(kind) {
        if (kind === 'song') return FAE_SONGS.slice();
        if (kind === 'rune') return FAE_RUNES.slice();
        return 0;
    }

    function faeValidateRepertoire(people, songs, runes) {
        var seq = faeSequences(people);
        var issues = [];
        var seen = {};
        function check(kind, list, sequence) {
            list.forEach(function (id) {
                if (seen[id]) issues.push({ code: 'duplicate', id: id, message: 'Формула уже изучена: ' + id });
                seen[id] = true;
                if (sequence.indexOf(id) < 0) issues.push({ code: 'foreign', id: id, message: 'Формула не входит в последовательность народа: ' + id });
            });
            var prefix = sequence.slice(0, list.length);
            if (prefix.join('|') !== list.join('|')) {
                issues.push({ code: 'sequence', message: 'Нарушена народная последовательность ' + kind });
            }
        }
        check('Песен', songs || [], seq.songs);
        check('Рун', runes || [], seq.runes);
        return { ok: issues.length === 0, issues: issues };
    }

    function faeFairyRank(rank) {
        if (!isWholeNumber(rank) || rank < 1) throw new Error('Ранг феи должен быть целым положительным');
        var seq = faeSequences('fairy');
        return {
            status: 'resolved',
            people: 'fairy',
            caste: 'fairy-rank-' + rank,
            rank: rank,
            pn: 6 + rank,
            songs: seq.songs.slice(0, Math.min(rank, seq.songs.length)),
            runes: seq.runes.slice(0, Math.min(rank, seq.runes.length)),
            silver: rank <= 6 ? 1 : rank,
            gems: rank > 6 ? 1 : 0,
            creatureId: 'fairy'
        };
    }

    function faeRepertoire(people, caste, opts) {
        opts = opts || {};
        if (/^fairy-rank-/.test(caste)) {
            return faeFairyRank(Number(caste.slice('fairy-rank-'.length)));
        }
        var entry = FAE_CASTES[caste];
        if (!entry) throw new Error('Неизвестное сословие фэйри: ' + caste);
        if (entry.people !== people) throw new Error('Сословие ' + caste + ' не принадлежит народу ' + people);
        var seq = faeSequences(people);
        var base = {
            people: people,
            caste: caste,
            pn: entry.pn,
            equipment: (entry.equipment || []).slice(),
            humanCommonMax: entry.humanCommonMax || null,
            extraMagicItems: entry.extraMagicItems || 0
        };
        if (entry.tracks) {
            if (opts.track) {
                var track = FAE_TRACKS[caste].filter(function (t) { return t.id === opts.track; })[0];
                if (!track) throw new Error('Неизвестный путь обучения: ' + opts.track);
                return Object.assign(base, {
                    status: 'resolved',
                    track: track.id,
                    tracks: FAE_TRACKS[caste].map(function (t) { return { id: t.id, label: t.label, songs: t.songs.slice(), runes: t.runes.slice() }; }),
                    songs: track.songs.slice(),
                    runes: track.runes.slice()
                });
            }
            return Object.assign(base, {
                status: 'needs-decision',
                reason: 'training-path',
                tracks: FAE_TRACKS[caste].map(function (t) { return { id: t.id, label: t.label, songs: t.songs.slice(), runes: t.runes.slice() }; })
            });
        }
        if (entry.refereeRepertoire) {
            if (!opts.songs && !opts.runes) {
                return Object.assign(base, {
                    status: 'needs-decision',
                    reason: 'referee-repertoire',
                    maxSongs: entry.maxSongs,
                    maxRunes: entry.maxRunes,
                    sequence: seq
                });
            }
            var songs = opts.songs || [];
            var runes = opts.runes || [];
            if (songs.length > entry.maxSongs || runes.length > entry.maxRunes) {
                return Object.assign(base, { status: 'invalid', issues: [{ code: 'limit', message: 'Репертуар превышает доступное число формул' }] });
            }
            var check = faeValidateRepertoire(people, songs, runes);
            if (!check.ok) return Object.assign(base, { status: 'invalid', issues: check.issues });
            return Object.assign(base, { status: 'resolved', songs: songs.slice(), runes: runes.slice() });
        }
        return Object.assign(base, {
            status: 'resolved',
            songs: seq.songs.slice(0, entry.songs),
            runes: seq.runes.slice(0, entry.runes)
        });
    }

    function faeCommonModes(opts) {
        opts = opts || {};
        var maxCost = opts.maxCost === undefined ? 6 : opts.maxCost;
        var pn = opts.pn;
        var exclude = opts.exclude || [];
        var candidates = [];
        FORMULAS.filter(function (f) { return f.group === 'common'; }).forEach(function (entry) {
            if (exclude.indexOf(entry.id) >= 0) return;
            var modes = formulaModes(entry, 'independent', null, pn).filter(function (m) {
                return m.available && m.cost <= maxCost;
            });
            if (!modes.length) return;
            candidates.push({
                id: entry.id,
                name: entry.name,
                modes: modes.map(function (m) { return { cost: m.cost, prep: m.prep, save: m.save, available: m.available }; })
            });
        });
        return { maxCost: maxCost, pn: pn, candidates: candidates };
    }

    function faeGoblinKingMagic() {
        return {
            art: 'human-common',
            pn: 12,
            maxCost: 3,
            exclude: ['common-telepathy'],
            candidates: faeCommonModes({ maxCost: 3, pn: 12, exclude: ['common-telepathy'] }).candidates,
            faeSongs: [],
            faeRunes: [],
            note: 'Только человеческие Общие Чары стоимостью не более 3, кроме Телепатии; Песен и Рун нет'
        };
    }

    function faeHumanCommonForCaste(caste) {
        var entry = FAE_CASTES[caste];
        if (!entry || !entry.humanCommonMax) throw new Error('Сословие не изучает человеческие Общие Чары: ' + caste);
        return Object.assign(
            { caste: caste, pn: entry.pn, sharedTension: true },
            faeCommonModes({ maxCost: entry.humanCommonMax, pn: entry.pn })
        );
    }

    function faeElfHumanSpellCompletion(rng) {
        var roll = rng.d6('к6 завершения человеческих Чар эльфа');
        return {
            roll: roll,
            active: roll !== 1,
            tensionRetained: true,
            sharedTension: true,
            note: roll === 1
                ? 'На 1 человеческие Чары не действуют; накопленное Напряжение сохраняется'
                : 'Человеческие Чары действуют; оба искусства используют общий Предел Напряжения'
        };
    }

    var FAE_PERMANENT_RUNES = [
        { id: 'rune-paralysis', carrier: 'item-or-structure', mode: 'renewable', duration: '10 раундов' },
        { id: 'rune-might', carrier: 'item-or-structure', mode: 'renewable', duration: '10 минут' },
        { id: 'rune-tomorrow', carrier: 'structure', mode: 'renewable', duration: 'туман 2 раунда; сон 24 местных часа цели' },
        { id: 'rune-invulnerability', carrier: 'item-or-structure', mode: 'renewable', duration: '20 раундов' },
        { id: 'rune-glamour', carrier: 'structure', mode: 'renewable', duration: '6 раундов' },
        { id: 'rune-mirage', carrier: 'structure', mode: 'renewable', duration: 'одни местные сутки' },
        { id: 'rune-foresight', carrier: 'item', mode: 'renewable', duration: '5 раундов' },
        { id: 'rune-bloodsight', carrier: 'item', mode: 'renewable', duration: '6 раундов; повтор только после полного восстановления' },
        { id: 'rune-quick-return', carrier: 'item', mode: 'renewable', duration: 'мгновенно' },
        { id: 'rune-traps', carrier: 'item-or-structure', mode: 'renewable', duration: 'скрытие до первого срабатывания; раскрытие и запуск однократны' },
        { id: 'rune-traps', carrier: 'item-or-structure', mode: 'permanent-property', duration: 'по описанию' },
        { id: 'rune-smith', carrier: 'weapon', mode: 'permanent-base', duration: 'по описанию' },
        { id: 'rune-blade', carrier: 'weapon', mode: 'permanent-base', duration: 'по описанию' }
    ];

    function faeCanBindPermanent(runeId, carrier, mode) {
        return FAE_PERMANENT_RUNES.some(function (entry) {
            if (entry.id !== runeId || entry.mode !== mode) return false;
            if (entry.carrier === carrier) return true;
            return entry.carrier === 'item-or-structure' && (carrier === 'item' || carrier === 'structure');
        });
    }

    function faeGuardRune(people, total, branch) {
        if (!isWholeNumber(total) || total < 2 || total > 12) throw new Error('Нужна сумма 2к6: ' + total);
        var id;
        if (people === 'dwarf') {
            if (total <= 6) id = 'rune-traps';
            else if (total === 7) {
                if (!isWholeNumber(branch) || branch < 1 || branch > 6) throw new Error('Для суммы 7 нужна дополнительная к6');
                id = branch <= 3 ? 'rune-traps' : 'rune-paralysis';
            } else if (total === 8) id = 'rune-paralysis';
            else if (total === 9) id = 'rune-tomorrow';
            else if (total === 10) id = 'rune-might';
            else id = 'rune-invulnerability';
        } else if (people === 'troll') {
            if (total <= 7) id = 'rune-traps';
            else if (total === 8 || total === 11) id = 'rune-glamour';
            else if (total === 9) id = 'rune-might';
            else id = 'rune-mirage';
        } else {
            throw new Error('Охранные Руны заданы только для дварфов и троллей: ' + people);
        }
        return { id: id, rune: id, name: FAE_BY_ID[id].name, source: 'Пещерные комплексы фэйри. Охранные Руны' };
    }

    var FAE_CRAFT = {
        permanentRitualDays: 7,
        ritualApplicationsPerDay: 2,
        completion: { spellcaster: 'extra-application-on-eighth-day', fae: 'second-application-on-seventh-day' },
        pnCost: { ordinary: 2, foreign: 4 },
        annualLimitDays: 365,
        baseRuneCost: 4,
        baseRuneDays: 7,
        structureResidenceDays: 28,
        structureCleansingDays: 14,
        structureCleansingTensionPerDay: 13,
        source: 'Начертательная магия и постоянное зачарование'
    };

    var FAE_LIGHT_IRON = {
        goblin: { daylightPenalty: true, canCastInDaylight: false, lightSpell: 'acts-as-daylight', artificialLight: 'does-not-trigger', iron: 'double-wounds', normalShadow: 'does-not-protect', darkRoom: 'no-restriction', underground: 'no-restriction' },
        dwarf: { daylightPenalty: true, canCastInDaylight: false, lightSpell: 'acts-as-daylight', artificialLight: 'does-not-trigger', iron: 'immune', normalShadow: 'does-not-protect', darkRoom: 'no-restriction', underground: 'no-restriction' },
        troll: { daylightPenalty: true, canCastInDaylight: false, lightSpell: 'acts-as-daylight', artificialLight: 'does-not-trigger', iron: 'double-wounds', normalShadow: 'does-not-protect', darkRoom: 'no-restriction', underground: 'no-restriction' },
        elf: { daylightPenalty: true, canCastInDaylight: false, lightSpell: 'acts-as-daylight', artificialLight: 'does-not-trigger', iron: 'double-wounds', normalShadow: 'does-not-protect', darkRoom: 'no-restriction', underground: 'no-restriction' },
        fairy: { daylightPenalty: true, canCastInDaylight: false, lightSpell: 'acts-as-daylight', artificialLight: 'does-not-trigger', iron: 'double-wounds', normalShadow: 'does-not-protect', darkRoom: 'no-restriction', underground: 'no-restriction' },
        bugbear: { daylightPenalty: false, iron: 'double-wounds', searingLightSaveModifier: -1, lightSpell: 'as-normal-daylight', artificialLight: 'none' },
        'dark-elf': { daylight: 'petrified-no-save', lightSpell: 'petrified-no-save', searingLight: 'petrified-no-save', artificialLight: 'none', iron: 'double-wounds', darkvision: true },
        'elf-horse': { daylightPenalty: true, canCastInDaylight: false, lightSpell: 'acts-as-daylight', artificialLight: 'does-not-trigger', iron: 'double-wounds' },
        'troll-horse': { daylightPenalty: true, canCastInDaylight: false, lightSpell: 'acts-as-daylight', artificialLight: 'does-not-trigger', iron: 'double-wounds' },
        'human-fae': { daylightPenalty: false, iron: 'none', note: 'Человек, освоивший искусство фэйри, не приобретает природных уязвимостей; особые условия каждой формулы сохраняются' }
    };

    function faeLightIron(people) {
        var entry = FAE_LIGHT_IRON[people];
        if (!entry) throw new Error('Нет правил света и железа для: ' + people);
        return Object.assign({ people: people }, entry);
    }

    function faeResolveLightAndFae() {
        return {
            lightSpell: 'active',
            faeFormula: 'active',
            bothTakeEffect: true,
            note: 'При одновременном завершении Чар Света и Песни или Руны оба воздействия вступают в силу'
        };
    }

    var FAE_RELATIONS = {
        'elf-troll': { attitude: 'war', action: 'attack-on-sight', capturesNobles: '1-10 months of torture before death', randomOverride: false },
        'elf-fairy': { attitude: 'ally', action: 'never-attack', randomOverride: false },
        'dwarf-goblin': { attitude: 'hostile', action: 'attack', note: 'нападают на гоблинов и всякого, кто этому препятствует', randomOverride: false },
        'dwarf-troll': { attitude: 'no-dealings', action: 'avoid', randomOverride: false },
        'fairy-troll': { attitude: 'hostile', action: 'attack', randomOverride: false },
        'goblin-troll': { attitude: 'dominant', action: 'tolerate-while-they-acknowledge-supremacy', randomOverride: false },
        'elf-elf': { attitude: 'kin', action: 'never-attack', magicAgainstKin: false, randomOverride: false },
        'fairy-fairy': { attitude: 'kin', action: 'never-attack-with-magic', magicAgainstKin: false, randomOverride: false }
    };

    function faeRelationKey(a, b) {
        return [a, b].sort().join('-');
    }

    function faeBetween(a, b) {
        var rule = FAE_RELATIONS[faeRelationKey(a, b)];
        if (!rule) return { attitude: 'none', action: 'no-special-rule', randomOverride: false };
        return Object.assign({ a: a, b: b }, rule);
    }

    var FAE_TREASURE = {
        goblin: {
            normal: { coins: [{ metal: 'bronze', dice: 'd6', min: 1, max: 6 }] },
            armored: { coins: [{ metal: 'bronze', min: 10, max: 100 }] },
            king: { coins: [{ metal: 'gold', min: 10, max: 100 }], jewelry: { dice: 'd3', min: 1, max: 3, onD6: { min: 1, max: 3 } } },
            lairMultiplier: 2,
            scope: 'individual'
        },
        dwarf: {
            castes: {
                dwarf: { outside: { coins: [{ metal: 'bronze', dice: 'd6', min: 1, max: 6 }] }, lair: { coins: [{ metal: 'silver', min: 2, max: 20 }], gems: { count: 1, onD6: { min: 1, max: 1 } } } },
                'dwarf-rune-master': { outside: { coins: [{ metal: 'silver', dice: 'd3', min: 1, max: 3 }] }, lair: { coins: [{ metal: 'silver', min: 1, max: 100 }], jewelry: { dice: 'd3', min: 1, max: 3 } } },
                'dwarf-rune-lord': { outside: { coins: [{ metal: 'silver', min: 1, max: 10 }] }, lair: { coins: [{ metal: 'silver', min: 20, max: 200 }], jewelry: { dice: 'd6', min: 1, max: 6, valueMultiplier: 2 }, things: { count: 1 }, magic: { count: 1 } } },
                'dwarf-king': { outside: { coins: [{ metal: 'silver', min: 10, max: 100 }] }, lair: { coins: [{ metal: 'gold', min: 10, max: 1000 }], gems: { min: 1, max: 10, valueMultiplier: 10 }, jewelry: { min: 2, max: 20, valueMultiplier: 5 }, things: { min: 2, max: 20 }, magic: { dice: 'd6', min: 1, max: 6 } } }
            },
            valueMultipliersApplyTo: 'items',
            note: 'Множители применяются к стоимости предметов, а не к монетам'
        },
        troll: {
            rank: { on2d6: { min: 11, max: 12 }, coins: [{ metal: 'bronze', min: 1, max: 10 }] },
            ogre: { on2d6: { min: 11, max: 12 }, coins: [{ metal: 'bronze', min: 1, max: 10 }] },
            trau: { on2d6: { min: 11, max: 12 }, gems: { dice: 'd3', min: 1, max: 3 } },
            lord: {
                outside: { coins: [{ metal: 'silver', min: 1, max: 100 }], gems: { dice: 'd6', min: 1, max: 6 }, jewelry: { dice: 'd3', min: 1, max: 3 } },
                lairExtra: { coins: [{ metal: 'silver', min: 400, max: 1000 }], gems: { min: 1, max: 4 }, things: { dice: 'd3', min: 1, max: 3 } }
            },
            king: {
                outside: { coins: [{ metal: 'silver', min: 1000, max: 1500 }], gems: { dice: 'd6', min: 1, max: 6 }, jewelry: { count: 1, valueMultiplier: 2 } },
                lairExtra: { coins: [{ metal: 'silver', min: 500, max: 5000 }], gems: { min: 2, max: 20 }, jewelry: { count: 1, valueMultiplier: 4 } }
            },
            hoard: { coins: [{ metal: 'gold', min: 100, max: 600 }], gems: { min: 1, max: 100 }, things: { min: 1, max: 10 } },
            hoardGuard: { withKing: 'king', withoutKing: 'lords' },
            prisoners: { lordRooms: { on2d6: [1, 2], countDice: 'd3' }, kingRooms: { dice: 'd6' } },
            ownership: { lordSilver: 'lord', kingSilver: 'king', jewelry: 'owner' },
            carriers: { lordSilver: 'rank-troll', kingSilver: 'trau-or-ogre' },
            carrierChoice: 'referee',
            scope: 'individual-and-hoard'
        },
        elf: {
            equipment: {
                prince: ['enchanted-sword', 'enchanted-armor'],
                master: ['enchanted-sword', 'enchanted-armor', 'two-magic-items']
            },
            castleTreasure: 'appendix-iii',
            note: 'Свойства зачарованного снаряжения и сокровища замка определяются по Приложению III'
        },
        fairy: {
            rank: { upTo6: { silver: 1, gems: 0 }, above6: { silver: 'rank', gems: 1 } },
            gemValueModifier: -2,
            gemValueMinimum: 1,
            castleTreasuryMultiplier: 2,
            note: 'Для казны замка в Иномирье — вдвое больше бросков, чем для эльфийского замка того же размера'
        },
        'dark-elf': { status: 'referee', note: 'Статья не задаёт таблицу сокровищ свартальвов' }
    };

    var FAE_EQUIPMENT = {
        goblin: { rank: 'без доспехов вне логова; пятая часть логова в кожаных доспехах' },
        dwarf: { rank: 'металлическое оружие и доспехи', 'dwarf-rune-master': 'зачарованный доспех', 'dwarf-rune-lord': 'зачарованные доспех и оружие', 'dwarf-king': 'зачарованные доспех и оружие' },
        troll: { rank: 'дубина или каменный топор, без доспеха', 'troll-lord': 'оружие и доспех из цветного металла', 'troll-king': 'зачарованные оружие и доспех' },
        elf: { rank: 'лук и меч', 'elf-prince': 'зачарованный меч и доспех эльфийской работы', 'elf-master': 'зачарованный меч и доспех, ещё два магических предмета' },
        fairy: { rank: 'маленький лук' },
        'dark-elf': { lair: 'десятая часть в кольчугах, остальные в кожаных доспехах', outside: 'снаряжение определяет Рефери' },
        ogre: { rank: 'брёвна, ветви и камни; изготовленного оружия нет' },
        trau: { rank: 'шкуры, в лучшем случае дубина' }
    };

    function faeTrollMounts(opts) {
        opts = opts || {};
        if (!opts.horsesIntroduced) {
            return { status: 'none', riders: [], count: 0, reason: 'referee-not-introduced', note: 'Кони троллей вводятся на усмотрение Рефери' };
        }
        var riders = [];
        if (opts.king) riders.push({ role: 'king', silver: null, creatureId: 'troll-horse', note: 'Король может ездить без порога серебра' });
        (opts.lords || []).forEach(function (lord, index) {
            if (lord && lord.silver > 500) {
                riders.push({ role: 'lord', lord: index + 1, silver: lord.silver, creatureId: 'troll-horse', note: 'Владыка с более чем 500 серебряными' });
            }
        });
        return { status: riders.length ? 'mounted' : 'eligible-none', riders: riders, count: riders.length, outsideOnly: true, source: 'Конь троллей' };
    }

    // <<< II.4B MAGIC DATA <<<

    // >>> II.4B PARTY MODEL >>>
    // Один список частей хранит численность. Производные виды (рядовые,
    // предводители, маги, союзники, подчинённые, кони) не дублируют счётчики.

    function faePart(key, category, label, count, extra) {
        extra = extra || {};
        wholeCount(count, label);
        var part = {
            key: key,
            category: category,
            label: label,
            count: count,
            includedInTotal: extra.includedInTotal === undefined ? true : extra.includedInTotal,
            creatureId: extra.creatureId || null,
            note: extra.note || null
        };
        if (extra.creatureId && BESTIARY_BY_ID[extra.creatureId]) part.stats = BESTIARY_BY_ID[extra.creatureId].stats;
        if (extra.magic) part.magic = extra.magic;
        if (extra.equipment) part.equipment = extra.equipment;
        if (extra.armor) part.armor = extra.armor;
        if (extra.pn !== undefined) part.pn = extra.pn;
        if (extra.spells) part.spells = extra.spells;
        if (extra.rank !== undefined) part.rank = extra.rank;
        return part;
    }

    function faeCounts(parts) {
        var total = 0;
        var combatants = 0;
        var rankAndFile = 0;
        parts.forEach(function (part) {
            if (part.category === 'mounts' || part.category === 'separate' || part.includedInTotal === false) return;
            total += part.count;
            if (part.combatant !== false) combatants += part.count;
            if (part.category === 'rankAndFile') rankAndFile += part.count;
        });
        return { total: total, combatants: combatants, rankAndFile: rankAndFile };
    }

    function faePartView(part) {
        var out = {
            key: part.key,
            label: part.label,
            count: part.count,
            category: part.category,
            creatureId: part.creatureId,
            includedInTotal: part.includedInTotal
        };
        if (part.magic) {
            out.caste = part.magic.caste || null;
            out.pn = part.magic.pn === undefined ? null : part.magic.pn;
            out.magicStatus = part.magic.status || 'resolved';
            out.repertoire = part.magic.repertoire || null;
        }
        if (part.equipment) out.equipment = part.equipment;
        if (part.armor) out.armor = part.armor;
        if (part.rank !== undefined) out.rank = part.rank;
        if (part.pn !== undefined) out.pn = part.pn;
        if (part.spells) out.spells = part.spells;
        if (part.note) out.note = part.note;
        if (part.stats) out.stats = part.stats;
        return out;
    }

    function faePartyView(parts, extra) {
        extra = extra || {};
        var counts = faeCounts(parts);
        var view = {
            total: counts.total,
            combatants: counts.combatants,
            rankAndFile: counts.rankAndFile,
            parts: parts,
            leaders: parts.filter(function (p) { return p.category === 'leaders'; }).map(faePartView),
            magi: parts.filter(function (p) { return p.magic && p.magic.countAsMage !== false; }).map(faePartView),
            allies: parts.filter(function (p) { return p.category === 'allies'; }).map(faePartView),
            subordinates: parts.filter(function (p) { return p.category === 'subordinates'; }).map(faePartView),
            mounts: parts.filter(function (p) { return p.category === 'mounts'; }).map(faePartView),
            separate: parts.filter(function (p) { return p.category === 'separate'; }).map(faePartView),
            magicCandidates: parts.filter(function (p) { return p.magic && p.magic.countAsMage === false; }).map(faePartView)
        };
        if (extra.source) view.source = extra.source;
        if (extra.kind) view.kind = extra.kind;
        if (extra.people) view.people = extra.people;
        if (extra.issue) view.issues = extra.issue.slice();
        if (!extra.skipEngaged) {
            view.engaged = extra.engagedParts
                ? faePartyView(extra.engagedParts, { skipEngaged: true })
                : { total: view.total, combatants: view.combatants, rankAndFile: view.rankAndFile };
            if (extra.remainderParts) view.remainder = faePartyView(extra.remainderParts, { skipEngaged: true });
        }
        return view;
    }

    function faeApplyLocalForces(parts, localForces) {
        if (localForces === undefined || localForces === null) {
            return { parts: parts, localRemainder: null, issues: [] };
        }
        wholeCount(localForces, 'Местные силы');
        var total = faeCounts(parts).total;
        if (total <= localForces) {
            return { parts: parts, localRemainder: localForces - total, issues: [] };
        }
        var protectedCount = parts.filter(function (p) {
            if (p.category === 'mounts' || p.category === 'separate' || p.includedInTotal === false) return false;
            return p.category === 'leaders' || p.magic;
        }).reduce(function (s, p) { return s + p.count; }, 0);
        if (protectedCount > localForces) {
            return {
                status: 'invalid',
                code: 'local-forces-below-command',
                issues: [{ code: 'local-forces-below-command', message: 'Местных сил меньше, чем предводителей и магов; требуется решение Рефери', available: localForces, required: protectedCount }]
            };
        }
        var excess = total - localForces;
        var removable = parts.filter(function (p) {
            return p.category === 'rankAndFile' || p.category === 'subordinates' || p.category === 'allies';
        });
        // Сначала снимаем рядовых, затем подчинённых и союзников. Внутри
        // рядовых идём с конца, чтобы сохранить более защищённые группы.
        var order = removable.filter(function (p) { return p.category === 'rankAndFile'; }).reverse()
            .concat(removable.filter(function (p) { return p.category === 'subordinates'; }))
            .concat(removable.filter(function (p) { return p.category === 'allies'; }));
        var removed = 0;
        var next = parts.map(function (p) { return Object.assign({}, p); });
        order.forEach(function (part) {
            if (excess <= 0) return;
            var target = next.filter(function (p) { return p.key === part.key; })[0];
            var take = Math.min(target.count, excess);
            target.count -= take;
            excess -= take;
            removed += take;
        });
        return {
            parts: next,
            localRemainder: 0,
            issues: removed ? [{ code: 'local-forces-capped', message: 'Численность ограничена известными местными силами', removed: removed, available: localForces }] : []
        };
    }

    function faeDateDecision(id, label, min, max, note) {
        return { id: id, label: label, min: min, max: max, note: note || null };
    }

    function faeReadDecisions(decisions, specs) {
        var values = {};
        var missing = [];
        var errors = [];
        specs.forEach(function (spec) {
            if (!decisions || decisions[spec.id] === undefined) {
                missing.push(spec);
                return;
            }
            var value = decisions[spec.id];
            if (!isWholeNumber(value) || value < spec.min || value > spec.max) {
                errors.push({ code: 'decision-out-of-range', id: spec.id, message: spec.label + ': нужно целое ' + spec.min + '–' + spec.max, value: value });
            } else {
                values[spec.id] = value;
            }
        });
        return { values: values, missing: missing, errors: errors };
    }

    function faeOptionalDecision(decisions, id, min, max) {
        if (!decisions || decisions[id] === undefined) return undefined;
        var value = decisions[id];
        if (!isWholeNumber(value) || value < min || value > max) return { __error: { code: 'decision-out-of-range', id: id, message: 'Решение ' + id + ': нужно целое ' + min + '–' + max, value: value } };
        return value;
    }

    function faePending(state, missing) {
        return {
            status: 'needs-decision',
            people: state.people,
            kind: state.kind,
            source: state.source,
            rolled: state.rolled,
            rolls: state.rolls,
            decisions: state.decisions,
            missing: missing,
            issues: state.issues || []
        };
    }

    function faeInvalid(state, code, issues) {
        return {
            status: 'invalid',
            code: code,
            people: state.people,
            kind: state.kind,
            source: state.source,
            rolled: state.rolled,
            rolls: state.rolls,
            issues: issues
        };
    }

    function faeFinish(state, parts, extra) {
        extra = extra || {};
        var local = faeApplyLocalForces(parts, state.options.localForces);
        if (local.status === 'invalid') return faeInvalid(state, local.code, local.issues);
        var view = faePartyView(local.parts, {
            source: state.source,
            kind: state.kind,
            people: state.people,
            issue: (state.issues || []).concat(local.issues),
            engagedParts: extra.engagedParts,
            remainderParts: extra.remainderParts
        });
        view.status = 'ready';
        view.rolled = state.rolled;
        view.rolls = state.rolls;
        view.decisions = state.decisions;
        if (extra.extra) Object.keys(extra.extra).forEach(function (k) { view[k] = extra.extra[k]; });
        view.localRemainder = local.localRemainder;
        if (local.localRemainder === null && state.options.localForces !== undefined) view.localRemainder = null;
        return view;
    }

    function faeMagicForCaste(caste) {
        var entry = FAE_CASTES[caste];
        if (!entry) return null;
        var repertoire = faeRepertoire(entry.people, caste);
        return { caste: caste, pn: entry.pn, status: repertoire.status, repertoire: repertoire };
    }

    // ---------- goblins ----------

    function faeGoblinAttack(total, opponents) {
        wholeCount(total, 'Численность гоблинов');
        if (opponents === undefined || opponents === null) {
            return { status: 'needs-context', note: 'Для правила 3:2 нужна численность противника', total: total };
        }
        wholeCount(opponents, 'Численность противника');
        if (opponents === 0) return { status: 'resolved', attacks: true, total: total, opponents: 0, note: 'Противников нет' };
        var attacks = total * 2 >= opponents * 3;
        return {
            status: 'resolved',
            attacks: attacks,
            total: total,
            opponents: opponents,
            threshold: opponents * 3 / 2,
            note: attacks ? 'Гоблины превосходят не менее чем три к двум' : 'Гоблины уступают правилу три к двум'
        };
    }

    function faeGoblinStart(opts, rng) {
        opts = opts || {};
        var location = opts.location || 'outside';
        if (location !== 'outside' && location !== 'lair') throw new Error('Неизвестное место встречи гоблинов: ' + location);
        var rolled = {};
        var issues = [];
        var kind = location;
        if (location === 'outside') {
            rolled.total = opts.total === undefined ? rng.d6n(5, '5к6 гоблинов вне логова').reduce(function (s, x) { return s + x; }, 0) : wholeCount(opts.total, 'Численность гоблинов');
            if (opts.bugbears !== undefined) {
                rolled.bugbears = wholeCount(opts.bugbears, 'Багбиры');
            } else if (opts.bugbearCheck === 'success' || opts.bugbearCheck === true) {
                rolled.bugbears = Math.floor(rolled.total / 10);
            } else if (opts.bugbearCheck === 'fail' || opts.bugbearCheck === false) {
                rolled.bugbears = 0;
            } else {
                var check = rng.d2d6('2к6 проверки багбиров');
                rolled.bugbearCheck = check;
                rolled.bugbears = check >= 8 ? Math.floor(rolled.total / 10) : 0;
            }
            if (rolled.bugbears > rolled.total) issues.push({ code: 'bugbears-exceed-total', message: 'Багбиров больше, чем гоблинов' });
        } else {
            rolled.population = opts.population === undefined ? rng.d6('к6×30 гоблинов в логове') * 30 : wholeCount(opts.population, 'Население логова');
            rolled.bugbears = opts.bugbears === undefined ? Math.max(15, Math.floor(rolled.population / 10)) : wholeCount(opts.bugbears, 'Багбиры');
            issues.push({ code: 'goblin-king-accounting', message: 'Король учитывается отдельно', status: 'open' });
        }
        return {
            status: issues.some(function (i) { return i.code === 'bugbears-exceed-total'; }) ? 'invalid' : 'ready',
            people: 'goblin',
            kind: kind,
            source: 'Приложение I. Гоблин' + (location === 'lair' ? '. Логово' : '. Встреча'),
            options: opts,
            rolled: rolled,
            decisions: [],
            issues: issues,
            rolls: []
        };
    }

    function faeGoblinBuild(state) {
        var rolled = state.rolled;
        var parts = [];
        var treasure = {
            personal: FAE_TREASURE.goblin,
            lairMultiplier: state.kind === 'lair' ? FAE_TREASURE.goblin.lairMultiplier : 1
        };
        if (state.kind === 'outside') {
            var bugbears = rolled.bugbears;
            if (bugbears > rolled.total) return faeInvalid(state, 'bugbears-exceed-total', state.issues);
            parts.push(faePart('unarmored', 'rankAndFile', 'Гоблины без доспехов', rolled.total - bugbears, { creatureId: 'goblin', armor: 'none' }));
            parts.push(faePart('bugbears', 'subordinates', 'Багбиры', bugbears, { creatureId: 'bugbear', note: 'Заменяют гоблинов без доспехов' }));
        } else {
            var armored = Math.floor(rolled.population / 5);
            parts.push(faePart('unarmored', 'rankAndFile', 'Гоблины без доспехов', rolled.population - armored, { creatureId: 'goblin', armor: 'none' }));
            parts.push(faePart('armored', 'rankAndFile', 'Гоблины в кожаных доспехах', armored, { creatureId: 'goblin', armor: 'leather' }));
            parts.push(faePart('bugbears', 'subordinates', 'Багбиры', rolled.bugbears, { creatureId: 'bugbear', note: 'Дополнительно в логове, не менее 15' }));
            parts.push(faePart('king', 'separate', 'Гоблинский король', 1, {
                creatureId: 'goblin',
                includedInTotal: false,
                magic: { art: 'human-common', caste: 'goblin-king', pn: 12, status: 'resolved', repertoire: faeGoblinKingMagic(), faeSongs: [], faeRunes: [], countAsMage: false },
                note: 'Учёт короля отдельно до авторского уточнения'
            }));
        }
        var view = faeFinish(state, parts, { extra: { treasure: treasure } });
        if (view.status === 'ready') {
            view.attack = faeGoblinAttack(faeCounts(parts).total, state.options.opponents);
            view.king = state.kind === 'lair' ? view.separate[0] : null;
        }
        return view;
    }

    // ---------- dwarves ----------

    var DWARF_KINDS = {
        2: 'hunt', 3: 'hunt', 4: 'hunt',
        5: 'noble-hunt', 6: 'noble-hunt',
        7: 'watch',
        8: 'guard', 9: 'guard',
        10: 'army', 11: 'army',
        12: 'great-army'
    };

    function faeDwarfKindFromSum(sumValue) {
        if (!isWholeNumber(sumValue) || sumValue < 2 || sumValue > 12) throw new Error('Сумма 2к6 вне диапазона: ' + sumValue);
        return DWARF_KINDS[sumValue];
    }

    function faeDwarfStart(opts, rng) {
        opts = opts || {};
        var kind = opts.kind;
        var rolled = {};
        if (!kind) {
            var sumValue = opts.sum;
            if (sumValue === undefined) sumValue = rng.d2d6('2к6 состава дварфов');
            rolled.sum = sumValue;
            kind = faeDwarfKindFromSum(sumValue);
        }
        var decisions = [];
        var masters = 0;
        var lords = 0;
        var king = 0;
        if (kind === 'hunt') {
            rolled.rankAndFile = opts.rankAndFile === undefined ? rng.d6('к6 дварфов на охоте') : wholeCount(opts.rankAndFile, 'Дварфы');
        } else if (kind === 'noble-hunt') {
            rolled.rankAndFile = opts.rankAndFile;
            if (rolled.rankAndFile === undefined) decisions.push(faeDateDecision('rankAndFile', 'Численность знатной охоты', 1, 10));
            masters = 1;
        } else if (kind === 'watch') {
            rolled.rankAndFile = opts.rankAndFile;
            if (rolled.rankAndFile === undefined) decisions.push(faeDateDecision('rankAndFile', 'Численность дозора', 10, 20));
            masters = 1;
        } else if (kind === 'guard') {
            masters = opts.masters === undefined ? rng.d6('к6 мастеров рун стражи') : wholeCount(opts.masters, 'Мастера рун');
            rolled.rankAndFile = masters * 5;
        } else if (kind === 'army') {
            lords = opts.lords === undefined ? rng.d3('к3 владык рун') : wholeCount(opts.lords, 'Владыки рун');
            rolled.rankAndFile = opts.rankAndFile === undefined ? lords * 200 : wholeCount(opts.rankAndFile, 'Дварфы');
            masters = opts.masters === undefined ? lords : wholeCount(opts.masters, 'Мастера рун');
        } else if (kind === 'great-army') {
            lords = opts.lords === undefined ? rng.d6('к6 владык рун великого войска') : wholeCount(opts.lords, 'Владыки рун');
            rolled.rankAndFile = opts.rankAndFile === undefined ? lords * 200 : wholeCount(opts.rankAndFile, 'Дварфы');
            masters = opts.masters === undefined ? lords : wholeCount(opts.masters, 'Мастера рун');
            king = opts.king === false ? 0 : 1;
        } else {
            throw new Error('Неизвестный отряд дварфов: ' + kind);
        }
        return {
            status: decisions.length ? 'needs-decision' : 'ready',
            people: 'dwarf',
            kind: kind,
            source: 'Приложение I. Дварф. ' + kind,
            options: opts,
            rolled: Object.assign(rolled, { masters: masters, lords: lords, king: king }),
            decisions: decisions,
            issues: [],
            rolls: []
        };
    }

    function faeDwarfParts(state, values) {
        var rolled = state.rolled;
        var rank = values.rankAndFile === undefined ? rolled.rankAndFile : values.rankAndFile;
        var masters = rolled.masters || 0;
        var lords = rolled.lords || 0;
        var king = rolled.king || 0;
        var parts = [];
        parts.push(faePart('dwarves', 'rankAndFile', 'Дварфы', rank, { creatureId: 'dwarf', equipment: FAE_EQUIPMENT.dwarf.rank }));
        if (masters) parts.push(faePart('rune-masters', 'magi', 'Мастера рун', masters, {
            creatureId: 'dwarf',
            equipment: FAE_EQUIPMENT.dwarf['dwarf-rune-master'],
            magic: faeMagicForCaste('dwarf-rune-master')
        }));
        if (lords) parts.push(faePart('rune-lords', 'leaders', 'Владыки рун', lords, {
            creatureId: 'dwarf',
            equipment: FAE_EQUIPMENT.dwarf['dwarf-rune-lord'],
            magic: faeMagicForCaste('dwarf-rune-lord')
        }));
        if (king) parts.push(faePart('king', 'leaders', 'Король дварфов', king, {
            creatureId: 'dwarf',
            equipment: FAE_EQUIPMENT.dwarf['dwarf-king'],
            magic: faeMagicForCaste('dwarf-king')
        }));
        return parts;
    }

    function faeDwarfBuild(state, decisions) {
        var read = faeReadDecisions(decisions, state.decisions);
        if (read.missing.length) return faePending(state, read.missing);
        if (read.errors.length) return faeInvalid(state, 'decision-out-of-range', read.errors);
        if (read.values.rankAndFile !== undefined) state.rolled.rankAndFile = read.values.rankAndFile;
        var parts = faeDwarfParts(state, read.values);
        var view = faeFinish(state, parts, {
            extra: {
                equipment: FAE_EQUIPMENT.dwarf,
                treasure: FAE_TREASURE.dwarf
            }
        });
        if (view.status === 'ready') {
            view.reinforcement = state.kind === 'watch'
                ? { status: 'not-created', note: 'Подкрепление дозора создаётся отдельной процедурой только по вызову' }
                : { status: 'not-applicable', note: 'Подкрепление предусмотрено только для дозора' };
        }
        return view;
    }

    function faeDwarfReinforcement(opts, rng) {
        opts = opts || {};
        if (!opts.called) return { status: 'none', reason: 'not-called', note: 'Вызова подкрепления не было' };
        if (opts.known) return opts.known;
        var roll = rng.d6('к6 вида подкрепления дварфов');
        var kind = roll <= 5 ? 'army' : 'great-army';
        var state = faeDwarfStart({ kind: kind }, rng);
        var party = faeDwarfBuild(state, {});
        return { status: 'reinforcement', kind: kind, roll: roll, party: party };
    }

    function faeDwarfTribe(opts, rng) {
        opts = opts || {};
        var guardParties = opts.guardParties === undefined ? rng.d6('к6 отрядов стражи племени') : wholeCount(opts.guardParties, 'Отряды стражи');
        var rank = 0;
        var masters = 0;
        var guardDetails = [];
        for (var i = 0; i < guardParties; i++) {
            var guard = faeDwarfBuild(faeDwarfStart({ kind: 'guard' }, rng), {});
            guardDetails.push(guard);
            rank += guard.rankAndFile;
            masters += guard.magi.filter(function (m) { return m.caste === 'dwarf-rune-master'; }).reduce(function (s, m) { return s + m.count; }, 0);
        }
        var great = faeDwarfBuild(faeDwarfStart({ kind: 'great-army' }, rng), {});
        rank += great.rankAndFile;
        masters += great.magi.filter(function (m) { return m.caste === 'dwarf-rune-master'; }).reduce(function (s, m) { return s + m.count; }, 0);
        var lords = great.magi.filter(function (m) { return m.caste === 'dwarf-rune-lord'; }).reduce(function (s, m) { return s + m.count; }, 0);
        var king = great.magi.filter(function (m) { return m.caste === 'dwarf-king'; }).reduce(function (s, m) { return s + m.count; }, 0);
        var parts = [
            faePart('dwarves', 'rankAndFile', 'Дварфы племени', rank, { creatureId: 'dwarf' })
        ];
        if (masters) parts.push(faePart('rune-masters', 'magi', 'Мастера рун', masters, { creatureId: 'dwarf', magic: faeMagicForCaste('dwarf-rune-master') }));
        if (lords) parts.push(faePart('rune-lords', 'leaders', 'Владыки рун', lords, { creatureId: 'dwarf', magic: faeMagicForCaste('dwarf-rune-lord') }));
        if (king) parts.push(faePart('king', 'leaders', 'Король дварфов', king, { creatureId: 'dwarf', magic: faeMagicForCaste('dwarf-king') }));
        var state = {
            people: 'dwarf', kind: 'tribe', source: 'Приложение I. Дварф. Население племени',
            options: opts, rolled: { guardParties: guardParties }, decisions: [], issues: [], rolls: []
        };
        var view = faeFinish(state, parts, { extra: { guardDetails: guardDetails, greatArmy: great } });
        return view;
    }

    function faeDwarfSpecialMission(rng) {
        var roll = rng.d6('к6 особого поручения знатной охоты');
        return { roll: roll, specialMission: roll === 1, source: 'Приложение I. Дварф. Знатная охота' };
    }

    function faeDwarfGreatArmyEnemy(rng) {
        var roll = rng.d6('к6 противника великого войска');
        var enemy = roll === 1 ? 'humans' : (roll <= 4 ? 'goblins' : (roll === 5 ? 'elves' : 'trolls'));
        return { roll: roll, enemy: enemy, source: 'Приложение I. Дварф. Великое войско' };
    }

    function faeDwarfHumanAffiliation(rng) {
        var roll = rng.d6('к6 принадлежности человеческого войска');
        return { roll: roll, affiliation: roll <= 2 ? 'light' : (roll <= 4 ? 'neutral' : 'dark') };
    }

    // ---------- trolls ----------

    var TROLL_OUTSIDE = {
        2: 'hunt-one', 3: 'hunt-one', 4: 'hunt-one', 5: 'hunt-one', 6: 'hunt-one',
        7: 'hunt-many', 8: 'hunt-many',
        9: 'noble-hunt', 10: 'noble-hunt',
        11: 'raids', 12: 'raids'
    };

    function faeTrollOutsideKind(sumValue, extra) {
        if (!isWholeNumber(sumValue) || sumValue < 2 || sumValue > 12) throw new Error('Сумма 2к6 вне диапазона: ' + sumValue);
        if (sumValue < 11) return { kind: TROLL_OUTSIDE[sumValue] };
        if (!isWholeNumber(extra) || extra < 1 || extra > 6) throw new Error('Для 11–12 нужна дополнительная к6');
        if (extra <= 3) return { kind: 'small-raid', extra: extra };
        if (extra <= 5) return { kind: 'large-raid', extra: extra };
        return { kind: 'royal-army', extra: extra };
    }

    function faeTrollTribeKind(sumValue, extra) {
        if (sumValue >= 2 && sumValue <= 6) return { kind: 'small-raid' };
        if (sumValue === 7) {
            if (!isWholeNumber(extra) || extra < 1 || extra > 6) throw new Error('Для суммы 7 нужна дополнительная к6');
            return { kind: extra <= 3 ? 'small-raid' : 'large-raid' };
        }
        if (sumValue >= 8 && sumValue <= 10) return { kind: 'large-raid' };
        if (sumValue >= 11 && sumValue <= 12) return { kind: 'royal-army' };
        throw new Error('Сумма 2к6 вне диапазона: ' + sumValue);
    }

    function faeTrollAlliedCheck(opts, rng) {
        if (opts.alliedSpellcaster !== undefined) return { present: Boolean(opts.alliedSpellcaster), source: 'known', roll: null };
        var roll = rng.d6('к6 союзного Заклинателя Тьмы');
        return { present: roll <= 2, source: 'roll', roll: roll };
    }

    function faeTrollStart(opts, rng) {
        opts = opts || {};
        var location = opts.location || 'outside';
        if (location !== 'outside' && location !== 'lair') throw new Error('Неизвестное место встречи троллей: ' + location);
        var rolled = {};
        var decisions = [];
        var kind;
        if (location === 'lair' && opts.largeLair) {
            kind = 'large-raid';
            rolled.largeLair = true;
            rolled.rankAndFile = opts.rankAndFile === undefined ? 200 : wholeCount(opts.rankAndFile, 'Рядовые тролли');
            rolled.lords = opts.lords === undefined ? 10 : wholeCount(opts.lords, 'Владыки');
            if (rolled.lairOgres === undefined) rolled.lairOgres = opts.lairOgres === undefined ? rng.d6('к6 огров в логове') : wholeCount(opts.lairOgres, 'Огры');
            rolled.lairTrau = 2;
            rolled.king = opts.king ? 1 : 0;
        } else if (location === 'lair' && opts.kind) {
            kind = opts.kind;
            if (rolled.lairOgres === undefined) rolled.lairOgres = opts.lairOgres === undefined ? rng.d6('к6 огров в логове') : wholeCount(opts.lairOgres, 'Огры');
            rolled.lairTrau = 2;
        } else if (location === 'lair') {
            var tribeSum = opts.tribeSum === undefined ? rng.d2d6('2к6 численности племени троллей') : opts.tribeSum;
            rolled.tribeSum = tribeSum;
            var extra = null;
            if (tribeSum === 7) extra = opts.tribeExtra === undefined ? rng.d6('к6 численности племени при сумме 7') : opts.tribeExtra;
            rolled.tribeExtra = extra;
            kind = faeTrollTribeKind(tribeSum, extra).kind;
            if (rolled.lairOgres === undefined) rolled.lairOgres = opts.lairOgres === undefined ? rng.d6('к6 огров в логове') : wholeCount(opts.lairOgres, 'Огры');
            rolled.lairTrau = 2;
        } else {
            var sumValue = opts.sum;
            if (opts.kind) {
                kind = opts.kind;
            } else {
                if (sumValue === undefined) sumValue = rng.d2d6('2к6 состава троллей');
                rolled.sum = sumValue;
                var extraRoll = null;
                if (sumValue >= 11) extraRoll = opts.extra === undefined ? rng.d6('к6 вида набега') : opts.extra;
                rolled.extra = extraRoll;
                kind = faeTrollOutsideKind(sumValue, extraRoll).kind;
            }
        }
        if (['hunt-one', 'hunt-many', 'noble-hunt', 'small-raid', 'large-raid', 'royal-army'].indexOf(kind) < 0) throw new Error('Неизвестный отряд троллей: ' + kind);
        var raidOrMore = ['small-raid', 'large-raid', 'royal-army'].indexOf(kind) >= 0;
        if (rolled.largeLair) {
            return {
                status: 'ready',
                people: 'troll',
                kind: kind,
                source: 'Приложение I. Тролль. Крупное логово',
                options: Object.assign({}, opts, { location: location }),
                rolled: rolled,
                decisions: [],
                issues: [],
                rolls: [],
                allied: faeTrollAlliedCheck(opts, rng)
            };
        }
        if (kind === 'hunt-one') {
            rolled.rankAndFile = opts.rankAndFile === undefined ? (function () {
                var face = rng.d6('к6 числа троллей на охоте');
                return face <= 3 ? 1 : (face <= 5 ? 2 : 3);
            })() : wholeCount(opts.rankAndFile, 'Тролли');
        } else if (kind === 'hunt-many') {
            rolled.rankAndFile = opts.rankAndFile;
            if (rolled.rankAndFile === undefined) decisions.push(faeDateDecision('rankAndFile', 'Численность охоты', 1, 10));
        } else if (kind === 'noble-hunt') {
            rolled.rankAndFile = opts.rankAndFile;
            if (rolled.rankAndFile === undefined) decisions.push(faeDateDecision('rankAndFile', 'Численность знатной охоты', 11, 20));
            rolled.lords = opts.lords === undefined ? rng.d3('к3 владык') : wholeCount(opts.lords, 'Владыки');
            if (location === 'lair') {
                if (rolled.lairOgres === undefined) rolled.lairOgres = opts.lairOgres === undefined ? rng.d6('к6 огров в логове') : wholeCount(opts.lairOgres, 'Огры');
                rolled.lairTrau = 2;
            } else {
                rolled.ogres = opts.ogres === undefined ? rng.d3('к3 огров') : wholeCount(opts.ogres, 'Огры');
            }
        } else if (kind === 'small-raid') {
            rolled.lords = opts.lords === undefined ? rng.d6('к6 владык малого набега') : wholeCount(opts.lords, 'Владыки');
            if (opts.rankPerLord === undefined) decisions.push(faeDateDecision('rankPerLord', 'Рядовых троллей при каждом владыке', 1, 10));
            else rolled.rankPerLord = wholeCount(opts.rankPerLord, 'Рядовые при владыке');
            if (location === 'lair') {
                if (rolled.lairOgres === undefined) rolled.lairOgres = opts.lairOgres === undefined ? rng.d6('к6 огров в логове') : wholeCount(opts.lairOgres, 'Огры');
                rolled.lairTrau = 2;
            } else {
                rolled.ogres = rolled.lords;
            }
        } else if (kind === 'large-raid') {
            rolled.lords = opts.lords;
            if (rolled.lords === undefined) decisions.push(faeDateDecision('lords', 'Число владык большого набега', 1, 10));
            if (location === 'lair') {
                if (rolled.lairOgres === undefined) rolled.lairOgres = opts.lairOgres === undefined ? rng.d6('к6 огров в логове') : wholeCount(opts.lairOgres, 'Огры');
                rolled.lairTrau = 2;
            } else {
                if (opts.ogres === undefined) decisions.push(faeDateDecision('ogres', 'Огры на весь большой набег', 11, 20));
                else rolled.ogres = wholeCount(opts.ogres, 'Огры');
                rolled.trau = rolled.lords;
            }
            if (opts.king === true) rolled.king = 1;
        } else if (kind === 'royal-army') {
            rolled.lords = opts.lords;
            if (rolled.lords === undefined) decisions.push(faeDateDecision('lords', 'Число владык королевского войска', 2, 13));
            if (location === 'lair') {
                if (rolled.lairOgres === undefined) rolled.lairOgres = opts.lairOgres === undefined ? rng.d6('к6 огров в логове') : wholeCount(opts.lairOgres, 'Огры');
                rolled.lairTrau = 2;
            } else {
                if (opts.trau === undefined) decisions.push(faeDateDecision('trau', 'Трау на всё королевское войско', 2, 20));
                else rolled.trau = wholeCount(opts.trau, 'Трау');
                rolled.ogres = opts.ogres === undefined ? rng.d2d6('2к6 огров королевского войска') : wholeCount(opts.ogres, 'Огры');
            }
            if (opts.king === true) rolled.king = 1;
        }
        var allied = raidOrMore ? faeTrollAlliedCheck(opts, rng) : { present: false, source: 'not-applicable', roll: null };
        return {
            status: decisions.length ? 'needs-decision' : 'ready',
            people: 'troll',
            kind: kind,
            source: 'Приложение I. Тролль' + (location === 'lair' ? '. Логово' : '. Встреча'),
            options: Object.assign({}, opts, { location: location }),
            rolled: rolled,
            decisions: decisions,
            issues: [],
            rolls: [],
            allied: allied
        };
    }

    function faeTrollBuild(state, decisions) {
        var read = faeReadDecisions(decisions, state.decisions);
        if (read.missing.length) return faePending(state, read.missing);
        if (read.errors.length) return faeInvalid(state, 'decision-out-of-range', read.errors);
        var rolled = state.rolled;
        var values = read.values;
        var rank = values.rankAndFile !== undefined ? values.rankAndFile : rolled.rankAndFile;
        var lords = values.lords !== undefined ? values.lords : rolled.lords;
        var rankPerLord = values.rankPerLord !== undefined ? values.rankPerLord : rolled.rankPerLord;
        if (state.kind === 'small-raid') rank = lords * rankPerLord;
        else if (state.kind === 'large-raid') rank = rolled.largeLair ? rolled.rankAndFile : lords * 20;
        else if (state.kind === 'royal-army') rank = lords * 50;
        var parts = [];
        parts.push(faePart('trolls', 'rankAndFile', 'Рядовые тролли', rank, { creatureId: 'troll', equipment: FAE_EQUIPMENT.troll.rank }));
        var lordMagic = state.options.lordMagic || null;
        var magicLords = 0;
        if (lordMagic) {
            if (!Array.isArray(lordMagic) || lordMagic.length !== lords) return faeInvalid(state, 'lord-magic-length', [{ code: 'lord-magic-length', message: 'Список магии владык должен совпадать с числом владык' }]);
            lordMagic.forEach(function (flag) { if (flag) magicLords++; });
        }
        if (lords - magicLords > 0) parts.push(faePart('troll-lords', 'leaders', 'Владыки троллей', lords - magicLords, {
            creatureId: 'troll-lord',
            equipment: FAE_EQUIPMENT.troll['troll-lord'],
            magic: lordMagic ? null : { caste: 'troll-lord', pn: 18, status: 'procedure-required', countAsMage: false, procedure: 'trollLordMagic' }
        }));
        if (magicLords > 0) {
            parts.push(faePart('troll-lord-magi', 'leaders', 'Владыки-маги', magicLords, {
                creatureId: 'troll-lord',
                equipment: FAE_EQUIPMENT.troll['troll-lord'],
                magic: {
                    caste: 'troll-lord', pn: 18, status: 'needs-decision',
                    repertoire: faeRepertoire('troll', 'troll-lord')
                }
            }));
        }
        if (rolled.king) parts.push(faePart('troll-king', 'leaders', 'Король троллей', 1, {
            creatureId: 'troll-king',
            equipment: FAE_EQUIPMENT.troll['troll-king'],
            magic: state.options.kingMagic === true
                ? { caste: 'troll-king', pn: 24, status: 'needs-decision', repertoire: faeRepertoire('troll', 'troll-king') }
                : { caste: 'troll-king', pn: 24, status: 'procedure-required', countAsMage: false, procedure: 'trollLordMagic' }
        }));
        var ogres = state.options.location === 'lair' ? rolled.lairOgres : (state.kind === 'small-raid' ? rolled.ogres : (values.ogres !== undefined ? values.ogres : rolled.ogres));
        var trau = state.options.location === 'lair' ? rolled.lairTrau : (state.kind === 'small-raid' ? 0 : (values.trau !== undefined ? values.trau : rolled.trau));
        if (state.kind === 'noble-hunt') {
            ogres = state.options.location === 'lair' ? rolled.lairOgres : (values.ogres !== undefined ? values.ogres : rolled.ogres);
            trau = state.options.location === 'lair' ? rolled.lairTrau : 0;
        }
        if (ogres) parts.push(faePart('ogres', 'subordinates', 'Огры', ogres, { creatureId: 'ogre' }));
        if (trau) parts.push(faePart('trau', 'subordinates', 'Трау', trau, { creatureId: 'trau' }));
        if (state.allied && state.allied.present) {
            parts.push(faePart('allied-spellcaster', 'allies', 'Союзный Заклинатель Тьмы', 1, {
                creatureId: 'human-spellcaster',
                pn: 15,
                spells: ['Коварство', 'Ненависть', 'Тьма', 'Левитация', 'Внушение'],
                note: 'Добавляется только после проверки 1–2 (к6)'
            }));
        }
        var view = faeFinish(state, parts, {
            extra: {
                equipment: FAE_EQUIPMENT.troll,
                treasure: {
                    personal: FAE_TREASURE.troll,
                    ownership: FAE_TREASURE.troll.ownership,
                    carriers: FAE_TREASURE.troll.carriers,
                    carrierChoice: FAE_TREASURE.troll.carrierChoice,
                    hoard: state.options.location === 'lair' ? FAE_TREASURE.troll.hoard : null
                },
                alliedCheck: state.allied
            }
        });
        if (view.status === 'ready') {
            view.magicNotice = 'Магические способности владык и короля троллей проверяются отдельно процедурой trollLordMagic; король не получает весь репертуар автоматически';
        }
        return view;
    }

    function faeTrollLordMagic(opts, rng) {
        opts = opts || {};
        var roll = opts.roll;
        if (roll === undefined) {
            if (opts.magic !== undefined) return { roll: null, magic: Boolean(opts.magic), source: 'known', repertoire: opts.magic ? faeRepertoire('troll', 'troll-lord') : null };
            roll = rng.d2d6('2к6 магических способностей владыки');
        }
        var magic = roll >= 9;
        return {
            roll: roll,
            magic: magic,
            source: opts.roll === undefined ? 'roll' : 'known',
            repertoire: magic ? faeRepertoire('troll', 'troll-lord') : null,
            note: magic ? 'Ум не ниже 10; конкретный репертуар и путь обучения определяет Рефери' : 'Искусство фэйри недоступно'
        };
    }

    function faeTrollPartyMagic(party, rng) {
        if (!party || party.people !== 'troll') throw new Error('Нужен отряд троллей');
        var magicLords = [];
        var knownMagic = party.parts.filter(function (p) { return p.key === 'troll-lord-magi'; })[0];
        if (knownMagic) {
            for (var k = 0; k < knownMagic.count; k++) {
                magicLords.push({
                    magic: true,
                    source: 'known',
                    pn: 18,
                    caste: 'troll-lord',
                    repertoire: faeRepertoire('troll', 'troll-lord')
                });
            }
        }
        var candidateLords = party.parts.filter(function (p) { return p.key === 'troll-lords'; })[0];
        var lordCount = candidateLords ? candidateLords.count : 0;
        var nonMagicLords = 0;
        for (var i = 0; i < lordCount; i++) {
            var result = faeTrollLordMagic({}, rng);
            if (result.magic) {
                result.pn = 18;
                result.caste = 'troll-lord';
                magicLords.push(result);
            } else {
                nonMagicLords++;
            }
        }
        var kingPart = party.parts.filter(function (p) { return p.key === 'troll-king'; })[0];
        var king = null;
        if (kingPart) {
            if (kingPart.magic && kingPart.magic.status === 'needs-decision') {
                king = { magic: true, source: 'known', pn: 24, caste: 'troll-king', repertoire: kingPart.magic.repertoire };
            } else {
                var kingRoll = rng.d2d6('2к6 магических способностей короля троллей');
                king = {
                    roll: kingRoll,
                    magic: kingRoll >= 9,
                    source: 'roll',
                    pn: 24,
                    caste: 'troll-king',
                    repertoire: kingRoll >= 9 ? faeRepertoire('troll', 'troll-king') : null,
                    note: 'Король не получает весь репертуар автоматически'
                };
            }
        }
        return {
            status: 'resolved',
            people: 'troll',
            magicLords: magicLords,
            nonMagicLords: nonMagicLords,
            magicLordCount: magicLords.length,
            king: king,
            source: 'Приложение I. Тролль. Магия'
        };
    }

    // ---------- elves ----------

    var ELF_OUTSIDE = {
        2: 'hunting', 3: 'hunting', 4: 'hunting', 5: 'hunting', 6: 'hunting',
        7: 'noble-hunt', 8: 'noble-hunt', 9: 'noble-hunt',
        10: 'small-raid',
        11: 'special', 12: 'special'
    };

    function faeElfOutsideKind(sumValue, extra) {
        if (!isWholeNumber(sumValue) || sumValue < 2 || sumValue > 12) throw new Error('Сумма 2к6 вне диапазона: ' + sumValue);
        if (sumValue < 11) return { kind: ELF_OUTSIDE[sumValue] };
        if (!isWholeNumber(extra) || extra < 1 || extra > 6) throw new Error('Для 11–12 нужна дополнительная к6');
        if (extra <= 3) return { kind: 'noble-raiders' };
        if (extra <= 5) return { kind: 'small-army' };
        return { kind: 'royal-army' };
    }

    function faeElfCastleKind(sumValue, extra) {
        if (!isWholeNumber(sumValue) || sumValue < 2 || sumValue > 12) throw new Error('Сумма 2к6 вне диапазона: ' + sumValue);
        if (sumValue <= 4) return { kind: 'noble-hunt' };
        if (sumValue === 5) return { kind: 'small-raid' };
        if (sumValue === 6) {
            if (!isWholeNumber(extra) || extra < 1 || extra > 6) throw new Error('Для суммы 6 внутри замка нужна дополнительная к6');
            if (extra <= 3) return { kind: 'noble-raiders' };
            if (extra <= 5) return { kind: 'small-army' };
            return { kind: 'royal-army' };
        }
        return { kind: 'royal-army' };
    }

    function faeElfStart(opts, rng) {
        opts = opts || {};
        var location = opts.location || 'outside';
        if (location !== 'outside' && location !== 'castle') throw new Error('Неизвестное место встречи эльфов: ' + location);
        var rolled = {};
        var decisions = [];
        var kind;
        if (opts.kind) {
            kind = opts.kind;
        } else {
            var sumValue = opts.sum === undefined ? rng.d2d6('2к6 состава эльфов') : opts.sum;
            rolled.sum = sumValue;
            var extra = null;
            if (location === 'outside' && sumValue >= 11) extra = opts.extra === undefined ? rng.d6('к6 вида отряда эльфов') : opts.extra;
            if (location === 'castle' && sumValue === 6) extra = opts.extra === undefined ? rng.d6('к6 вида отряда эльфов в замке') : opts.extra;
            rolled.extra = extra;
            kind = location === 'castle' ? faeElfCastleKind(sumValue, extra).kind : faeElfOutsideKind(sumValue, extra).kind;
        }
        if (kind === 'hunting') {
            rolled.total = opts.total === undefined ? rng.d6('к6 эльфов охотничьего отряда') : wholeCount(opts.total, 'Эльфы');
            if (opts.huntingMage !== undefined) {
                rolled.huntingMage = opts.huntingMage ? 1 : 0;
                rolled.huntingMageSource = 'known';
            } else {
                var mageSum = rng.d2d6('2к6 мага охоты');
                rolled.huntingMageSum = mageSum;
                rolled.huntingMage = mageSum >= 2 && mageSum <= 3 ? 1 : 0;
                rolled.huntingMageSource = 'roll';
            }
        } else if (kind === 'noble-hunt') {
            rolled.total = opts.total;
            if (rolled.total === undefined) decisions.push(faeDateDecision('total', 'Численность знатных охотников', 2, 20));
            rolled.nobleMages = opts.nobleMages === undefined ? rng.d3('к3 магов знатной охоты') : wholeCount(opts.nobleMages, 'Маги знатной охоты');
        } else if (kind === 'small-raid') {
            rolled.total = opts.total;
            if (rolled.total === undefined) decisions.push(faeDateDecision('total', 'Численность малого набега', 10, 60));
            rolled.raidingMages = opts.raidingMages === undefined ? rng.d6('к6 магов набега') : wholeCount(opts.raidingMages, 'Маги набега');
        } else if (kind === 'noble-raiders') {
            rolled.total = opts.total;
            if (rolled.total === undefined) decisions.push(faeDateDecision('total', 'Численность знатных налётчиков', 20, 120));
            rolled.nobleMages = opts.nobleMages === undefined ? rng.d2d6('2к6 магов знатной охоты') : wholeCount(opts.nobleMages, 'Маги знатной охоты');
            rolled.princes = 1;
        } else if (kind === 'small-army') {
            rolled.total = opts.total;
            if (rolled.total === undefined) decisions.push(faeDateDecision('total', 'Численность малого войска', 50, 500));
            rolled.raidingMages = opts.raidingMages;
            if (rolled.raidingMages === undefined) decisions.push(faeDateDecision('raidingMages', 'Маги набега в малом войске', 1, 10));
            rolled.princes = 1;
        } else if (kind === 'royal-army') {
            rolled.total = opts.total;
            if (rolled.total === undefined) decisions.push(faeDateDecision('total', 'Численность королевского войска', 400, 1000));
            rolled.raidingMages = opts.raidingMages;
            if (rolled.raidingMages === undefined) decisions.push(faeDateDecision('raidingMages', 'Маги набега в королевском войске', 4, 10));
            rolled.princes = opts.princes === undefined ? rng.d3('к3 принцев') : wholeCount(opts.princes, 'Принцы');
            rolled.master = 1;
        } else {
            throw new Error('Неизвестный отряд эльфов: ' + kind);
        }
        if (opts.mounted !== undefined) {
            rolled.mounted = Boolean(opts.mounted);
            rolled.mountedSource = 'known';
        } else if (opts.distanceHexes !== undefined) {
            if (opts.distanceHexes > 10) {
                rolled.mounted = true;
                rolled.mountedSource = 'distance';
            } else {
                var mountSum = rng.d2d6('2к6 конного отряда в пределах десяти гексов');
                rolled.mountSum = mountSum;
                rolled.mounted = mountSum <= 7;
                rolled.mountedSource = 'roll';
            }
        } else {
            rolled.mounted = null;
            rolled.mountedSource = 'needs-context';
        }
        return {
            status: decisions.length ? 'needs-decision' : 'ready',
            people: 'elf',
            kind: kind,
            source: 'Приложение I. Эльф. Состав отряда',
            options: Object.assign({}, opts, { location: location }),
            rolled: rolled,
            decisions: decisions,
            issues: [],
            rolls: []
        };
    }

    function faeElfBuild(state, decisions) {
        var read = faeReadDecisions(decisions, state.decisions);
        if (read.missing.length) return faePending(state, read.missing);
        if (read.errors.length) return faeInvalid(state, 'decision-out-of-range', read.errors);
        var rolled = state.rolled;
        var values = read.values;
        var raidingOverride = faeOptionalDecision(decisions, 'raidingMages', state.kind === 'royal-army' ? 4 : 1, 10);
        var princeOverride = faeOptionalDecision(decisions, 'princes', 1, 3);
        if (raidingOverride && raidingOverride.__error) return faeInvalid(state, 'decision-out-of-range', [raidingOverride.__error]);
        if (princeOverride && princeOverride.__error) return faeInvalid(state, 'decision-out-of-range', [princeOverride.__error]);
        var total = values.total !== undefined ? values.total : rolled.total;
        if (total === undefined) throw new Error('Численность эльфов не определена');
        var magi = [];
        if (state.kind === 'hunting') {
            if (rolled.huntingMage) magi.push({ key: 'hunting-mage', label: 'Маг охоты', count: 1, caste: 'elf-hunting-mage' });
        } else if (state.kind === 'noble-hunt') {
            if (rolled.nobleMages) magi.push({ key: 'noble-hunting-mages', label: 'Маги знатной охоты', count: rolled.nobleMages, caste: 'elf-noble-hunting-mage' });
        } else if (state.kind === 'small-raid') {
            if (rolled.raidingMages) magi.push({ key: 'raiding-mages', label: 'Маги набега', count: rolled.raidingMages, caste: 'elf-raiding-mage' });
        } else if (state.kind === 'noble-raiders') {
            if (rolled.nobleMages) magi.push({ key: 'noble-hunting-mages', label: 'Маги знатной охоты', count: rolled.nobleMages, caste: 'elf-noble-hunting-mage' });
        } else if (state.kind === 'small-army') {
            magi.push({ key: 'raiding-mages', label: 'Маги набега', count: values.raidingMages !== undefined ? values.raidingMages : (raidingOverride !== undefined ? raidingOverride : rolled.raidingMages), caste: 'elf-raiding-mage' });
        } else if (state.kind === 'royal-army') {
            magi.push({ key: 'raiding-mages', label: 'Маги набега', count: values.raidingMages !== undefined ? values.raidingMages : (raidingOverride !== undefined ? raidingOverride : rolled.raidingMages), caste: 'elf-raiding-mage' });
        }
        var princeCount = state.kind === 'noble-raiders' || state.kind === 'small-army' ? 1 : (state.kind === 'royal-army' ? (princeOverride !== undefined ? princeOverride : rolled.princes) : 0);
        var masterCount = state.kind === 'royal-army' ? 1 : 0;
        var mageTotal = magi.reduce(function (s, m) { return s + m.count; }, 0);
        var fixedLeaders = princeCount + masterCount;
        if (total < mageTotal + fixedLeaders) {
            return faeInvalid(state, 'composition-does-not-fit', [{
                code: 'composition-does-not-fit',
                message: 'Численность не может быть меньше числа магов и предводителей; выберите большее число или действительный состав',
                total: total,
                magi: mageTotal,
                leaders: fixedLeaders,
                minimum: mageTotal + fixedLeaders
            }]);
        }
        var rank = total - mageTotal - fixedLeaders;
        var parts = [];
        parts.push(faePart('rank', 'rankAndFile', 'Эльфы', rank, { creatureId: 'elf', equipment: FAE_EQUIPMENT.elf.rank }));
        magi.forEach(function (m) {
            parts.push(faePart(m.key, 'magi', m.label, m.count, {
                creatureId: 'elf',
                magic: faeMagicForCaste(m.caste)
            }));
        });
        if (princeCount) parts.push(faePart('prince', 'leaders', 'Принцы', princeCount, {
            creatureId: 'elf',
            equipment: FAE_EQUIPMENT.elf['elf-prince'],
            magic: faeMagicForCaste('elf-prince')
        }));
        if (masterCount) parts.push(faePart('master', 'leaders', 'Мастер', masterCount, {
            creatureId: 'elf',
            equipment: FAE_EQUIPMENT.elf['elf-master'],
            magic: faeMagicForCaste('elf-master')
        }));
        if (rolled.mounted) parts.push(faePart('elf-horses', 'mounts', 'Эльфийские кони', total, { creatureId: 'elf-horse', includedInTotal: false }));
        var view = faeFinish(state, parts, {
            extra: {
                equipment: FAE_EQUIPMENT.elf,
                treasure: FAE_TREASURE.elf,
                mounted: rolled.mounted,
                mountedSource: rolled.mountedSource,
                mountStatus: rolled.mounted === null ? 'needs-context' : 'resolved'
            }
        });
        if (view.status === 'ready') view.mageCount = mageTotal;
        return view;
    }

    function faeElfAttackDecision(opts, rng) {
        opts = opts || {};
        wholeCount(opts.elves, 'Эльфы');
        wholeCount(opts.humans, 'Люди');
        var roll = opts.roll === undefined ? rng.d6('к6 нападения эльфов на людей') : opts.roll;
        var eligible = opts.humans <= opts.elves * 2;
        return {
            roll: roll,
            eligible: eligible,
            attacks: roll >= 1 && roll <= 3 && eligible,
            note: 'Эльфы нападают на 1–3 (к6), если людей не больше чем вдвое больше эльфов',
            source: 'Приложение I. Эльф. Встреча'
        };
    }

    function faeElfDetachmentView(party, engagedParts, remainderParts, travelers) {
        var engaged = faePartyView(engagedParts, { source: party.source, kind: party.kind, people: 'elf' });
        var remainder = faePartyView(remainderParts, { source: party.source, kind: party.kind, people: 'elf' });
        return {
            status: 'ready',
            people: 'elf',
            kind: party.kind,
            travelers: travelers,
            total: party.total,
            engaged: engaged,
            remainder: remainder,
            invariant: engaged.total + remainder.total === party.total,
            source: party.source
        };
    }

    function faeDetachElves(party, opts) {
        opts = opts || {};
        if (['noble-raiders', 'small-army', 'royal-army'].indexOf(party.kind) < 0) {
            return { status: 'not-applicable', kind: party.kind, note: 'Правило выделения задано для знатных налётчиков, малого и королевского войска' };
        }
        if (!isWholeNumber(opts.travelers) || opts.travelers < 1) {
            return { status: 'needs-context', code: 'travelers-required', message: 'Нужно число путников' };
        }
        var travelers = opts.travelers;
        if ((party.kind === 'noble-raiders' || party.kind === 'small-army') && travelers * 2 >= party.total) {
            return faeElfDetachmentView(party, party.parts, [], travelers);
        }
        var base = (party.kind === 'royal-army' ? 3 : 2) * travelers;
        var mageKey = party.kind === 'noble-raiders' ? 'noble-hunting-mages' : 'raiding-mages';
        var magePart = party.parts.filter(function (p) { return p.key === mageKey; })[0];
        var junior = magePart ? magePart.count : 0;
        var half = Math.ceil(junior / 2);
        var prince = party.kind === 'royal-army' ? 1 : 0;
        var required = base + half + prince;
        if (required > party.total || base > party.rankAndFile) {
            return {
                status: 'needs-decision',
                code: 'detachment-too-small',
                message: 'Выделенная группа не вмещает положенных магов и бойцов; требуется решение Рефери с учётом действительного состава',
                travelers: travelers,
                required: required,
                available: party.total,
                rankAvailable: party.rankAndFile,
                juniorMages: junior,
                note: 'Часть войска не увеличивает исходную численность'
            };
        }
        var engagedParts = [];
        var remainderParts = party.parts.map(function (p) { return Object.assign({}, p); });
        function take(key, label, category, count, extra) {
            if (!count) return;
            engagedParts.push(faePart(key, category, label, count, extra));
            var target = remainderParts.filter(function (p) { return p.key === key; })[0];
            if (target) target.count -= count;
        }
        take('rank', 'Выделенные эльфы', 'rankAndFile', base, { creatureId: 'elf' });
        take(mageKey, 'Выделенные маги', 'magi', half, { creatureId: 'elf', magic: faeMagicForCaste(magePart ? magePart.magic.caste : 'elf-raiding-mage') });
        if (prince) take('prince', 'Выделенный принц', 'leaders', 1, { creatureId: 'elf', magic: faeMagicForCaste('elf-prince') });
        remainderParts = remainderParts.filter(function (p) { return p.count > 0; });
        return faeElfDetachmentView(party, engagedParts, remainderParts, travelers);
    }

    // ---------- fairies ----------

    var FAIRY_ROWS = {
        'row-2-5': { ranges: { 1: [1, 10], 2: [1, 6] } },
        'row-6': { ranges: { 1: [1, 10], 2: [1, 10], 4: [1, 4], 6: [1, 1] } },
        'row-8': { ranges: { 1: [2, 20], 2: [1, 10], 4: [1, 6], 6: [1, 1] } },
        'row-9-10': { ranges: { 1: [1, 100], 2: [2, 20], 4: [1, 10], 6: [1, 6], 10: [1, 1] } },
        'row-11': { ranges: { 1: [1, 100], 2: [2, 20], 4: [2, 20], 6: [1, 10], 10: [1, 1] } },
        'row-12': { ranges: { 1: [1, 100], 2: [1, 100], 4: [2, 20], 6: [1, 10], 10: [1, 4], 15: [1, 1] } }
    };
    var FAIRY_RANKS = [1, 2, 4, 6, 10, 15];

    function faeFairyRow(sumValue, extra) {
        if (!isWholeNumber(sumValue) || sumValue < 2 || sumValue > 12) throw new Error('Сумма 2к6 вне диапазона: ' + sumValue);
        if (sumValue <= 5) return 'row-2-5';
        if (sumValue === 6) return 'row-6';
        if (sumValue === 7) {
            if (!isWholeNumber(extra) || extra < 1 || extra > 6) throw new Error('Для суммы 7 нужна дополнительная к6');
            return extra <= 3 ? 'row-6' : 'row-8';
        }
        if (sumValue === 8) return 'row-8';
        if (sumValue <= 10) return 'row-9-10';
        if (sumValue === 11) return 'row-11';
        return 'row-12';
    }

    function faeFairyStart(opts, rng) {
        opts = opts || {};
        var sumValue = opts.sum === undefined ? rng.d2d6('2к6 встречи фей') : opts.sum;
        var extra = null;
        if (sumValue === 7) extra = opts.extra === undefined ? rng.d6('к6 ветви встречи фей') : opts.extra;
        var row = faeFairyRow(sumValue, extra);
        var decisions = [];
        FAIRY_RANKS.forEach(function (rank) {
            var range = FAIRY_ROWS[row].ranges[rank];
            if (range) decisions.push(faeDateDecision('rank' + rank, 'Численность фей ранга ' + rank, range[0], range[1]));
        });
        return {
            status: 'needs-decision',
            people: 'fairy',
            kind: row,
            row: row,
            source: 'Приложение I. Фея. Встречи',
            options: opts,
            rolled: { sum: sumValue, extra: extra },
            decisions: decisions,
            issues: [],
            rolls: []
        };
    }

    function faeFairyBuild(state, decisions) {
        var read = faeReadDecisions(decisions, state.decisions);
        if (read.missing.length) return faePending(state, read.missing);
        if (read.errors.length) return faeInvalid(state, 'decision-out-of-range', read.errors);
        var ranges = FAIRY_ROWS[state.row].ranges;
        var parts = [];
        var ranks = FAIRY_RANKS.map(function (rank) {
            var range = ranges[rank];
            var count = range ? read.values['rank' + rank] : 0;
            var info = faeFairyRank(rank);
            if (count) {
                parts.push(faePart('rank-' + rank, rank >= 10 ? 'leaders' : 'rankAndFile', 'Феи ранга ' + rank, count, {
                    creatureId: 'fairy',
                    rank: rank,
                    equipment: FAE_EQUIPMENT.fairy.rank,
                    magic: { caste: info.caste, pn: info.pn, status: 'resolved', repertoire: info }
                }));
            }
            return { rank: rank, count: count, pn: info.pn, songs: info.songs, runes: info.runes, silver: info.silver * count, gems: info.gems * count };
        });
        var view = faeFinish(state, parts, {
            extra: {
                row: state.row,
                ranks: ranks,
                equipment: FAE_EQUIPMENT.fairy,
                treasure: FAE_TREASURE.fairy
            }
        });
        return view;
    }

    function faeFairyGem(rng) {
        var gem = rollGem(rng);
        var type = GEM_TABLE.filter(function (g) { return gem.typeRoll >= g.min && gem.typeRoll <= g.max; })[0];
        var valueRoll = Math.max(1, gem.valueRoll - 2);
        return Object.assign({}, gem, {
            valueRoll: valueRoll,
            valueSilver: (valueRoll - 1) * type.multiplier,
            valueBronze: (valueRoll - 1) * type.multiplier * 100,
            flawed: valueRoll === 1,
            valueModifier: -2,
            valueMinimum: 1
        });
    }

    function faeFairyTreasure(rank, rng) {
        var info = faeFairyRank(rank);
        var out = { rank: rank, silver: info.silver, gems: info.gems, gem: null };
        if (info.gems) out.gem = faeFairyGem(rng);
        return out;
    }

    // ---------- dark elves ----------

    function faeDarkElfStart(opts, rng) {
        opts = opts || {};
        var location = opts.location || 'outside';
        if (location !== 'outside' && location !== 'lair') throw new Error('Неизвестное место встречи свартальвов: ' + location);
        var decisions = [];
        var rolled = {};
        if (opts.population !== undefined) rolled.population = wholeCount(opts.population, 'Население свартальвов');
        else decisions.push(faeDateDecision('population', location === 'lair' ? 'Население логова свартальвов' : 'Численность свартальвов', location === 'lair' ? 30 : 3, location === 'lair' ? 180 : 30));
        return {
            status: decisions.length ? 'needs-decision' : 'ready',
            people: 'dark-elf',
            kind: location,
            source: 'Приложение I. Чёрный эльф (свартальв)' + (location === 'lair' ? '. Логово' : '. Встреча'),
            options: opts,
            rolled: rolled,
            decisions: decisions,
            issues: [],
            rolls: []
        };
    }

    function faeDarkElfBuild(state, decisions) {
        var read = faeReadDecisions(decisions, state.decisions);
        if (read.missing.length) return faePending(state, read.missing);
        if (read.errors.length) return faeInvalid(state, 'decision-out-of-range', read.errors);
        var population = state.rolled.population !== undefined ? state.rolled.population : read.values.population;
        var parts = [];
        if (state.kind === 'lair') {
            var chain = Math.floor(population / 10);
            parts.push(faePart('chain', 'rankAndFile', 'Свартальвы в кольчугах', chain, { creatureId: 'dark-elf', armor: 'chain' }));
            parts.push(faePart('leather', 'rankAndFile', 'Свартальвы в кожаных доспехах', population - chain, { creatureId: 'dark-elf', armor: 'leather' }));
        } else {
            parts.push(faePart('dark-elves', 'rankAndFile', 'Свартальвы', population, { creatureId: 'dark-elf', armor: 'referee' }));
        }
        return faeFinish(state, parts, {
            extra: {
                population: population,
                equipment: FAE_EQUIPMENT['dark-elf'],
                armor: state.kind === 'lair' ? { chain: Math.floor(population / 10), leather: population - Math.floor(population / 10) } : { status: 'referee' }
            }
        });
    }

    function faeDarkElfAmbush(opts) {
        opts = opts || {};
        if (!isWholeNumber(opts.lured) || opts.lured < 1) throw new Error('Нужно число заманенных путников');
        var required = opts.lured * 4;
        if (opts.available === undefined || opts.available === null) {
            return { status: 'needs-context', lured: opts.lured, required: required, engaged: null, shortfall: null, note: 'Местные силы неизвестны; недостающих не создаём' };
        }
        wholeCount(opts.available, 'Местные силы');
        var engaged = Math.min(required, opts.available);
        return {
            status: engaged < required ? 'limited' : 'ready',
            lured: opts.lured,
            required: required,
            engaged: engaged,
            shortfall: required - engaged,
            source: 'Приложение I. Чёрный эльф. Ложный проводник'
        };
    }

    function faeDarkElfFate(rng) {
        var roll = rng.d2d6('2к6 судьбы последовавших за проводником');
        return {
            roll: roll,
            result: roll <= 6 ? 'lost' : 'ambush',
            oncePerGroup: true,
            source: 'Приложение I. Чёрный эльф. Ложный проводник'
        };
    }

    // ---------- shared entry points ----------

    var FAE_STARTERS = {
        goblin: faeGoblinStart,
        dwarf: faeDwarfStart,
        troll: faeTrollStart,
        elf: faeElfStart,
        fairy: faeFairyStart,
        'dark-elf': faeDarkElfStart
    };

    var FAE_BUILDERS = {
        goblin: faeGoblinBuild,
        dwarf: faeDwarfBuild,
        troll: faeTrollBuild,
        elf: faeElfBuild,
        fairy: faeFairyBuild,
        'dark-elf': faeDarkElfBuild
    };

    function faeStartParty(people, opts, rng) {
        if (!FAE_STARTERS[people]) throw new Error('Нет процедуры отряда для народа: ' + people);
        if (!rng) throw new Error('Для старта отряда нужен источник бросков');
        var before = rng.log().length;
        var state = FAE_STARTERS[people](opts || {}, rng);
        state.people = people;
        state.rolls = rng.log().slice(before);
        return state;
    }

    function faeFinishParty(state, decisions) {
        if (!state || !state.people) throw new Error('Нужно состояние отряда');
        var builder = FAE_BUILDERS[state.people];
        if (!builder) throw new Error('Нет сборщика отряда для народа: ' + state.people);
        return builder(state, decisions || {});
    }

    function faeNoRng() {
        return createRollSource([]);
    }

    var FAE_POPULATIONS = {
        goblin: function (opts, rng) {
            var state = faeStartParty('goblin', Object.assign({ location: 'lair' }, opts || {}), rng || faeNoRng());
            var party = faeGoblinBuild(state);
            if (party.status === 'ready') {
                party.bugbears = party.subordinates.filter(function (p) { return p.key === 'bugbears'; }).reduce(function (s, p) { return s + p.count; }, 0);
                party.king = party.separate[0] || null;
            }
            return party;
        },
        dwarf: function (opts, rng) {
            return faeDwarfTribe(opts || {}, rng || faeNoRng());
        },
        trollLair: function (opts, rng) {
            return faeTrollStart(Object.assign({ location: 'lair' }, opts || {}), rng || faeNoRng());
        },
        elfCastle: function (opts, rng) {
            opts = opts || {};
            rng = rng || faeNoRng();
            return {
                status: 'needs-decision',
                reason: 'no-population-procedure',
                people: 'elf',
                kind: 'castle',
                knownPopulation: opts.population === undefined ? null : opts.population,
                note: 'Книга не задаёт полное население эльфийского замка; встреченный отряд не равен населению. Полное население и распределение по помещениям определяет Рефери (II.4c).',
                treasury: 'Приложение III'
            };
        },
        fairyCastle: function (opts, rng) {
            opts = opts || {};
            rng = rng || faeNoRng();
            return {
                status: 'needs-decision',
                reason: 'no-population-procedure',
                people: 'fairy',
                kind: 'castle',
                knownPopulation: opts.population === undefined ? null : opts.population,
                treasuryRollMultiplier: 2,
                note: 'Книга не задаёт население замка фей; встреченный отряд не равен населению. Для казны замка в Иномирье — вдвое больше бросков, чем для эльфийского замка того же размера.',
                treasury: 'Приложение III'
            };
        },
        darkElfLair: function (opts, rng) {
            var state = faeStartParty('dark-elf', Object.assign({ location: 'lair' }, opts || {}), rng || faeNoRng());
            return faeDarkElfBuild(state, {});
        }
    };

    function faeReligion() {
        return {
            note: 'Народы фэйри считают заключение соглашений с богами тягчайшим преступлением',
            source: 'Приложение II. Песни и руны фэйри'
        };
    }

    // <<< II.4B PARTY CORE <<<

    function faePartyHandler(people) {
        return function (opts, rng) {
            return faeStartParty(people, opts || {}, rng || faeNoRng());
        };
    }

    function faeBugbearEncounter(opts, rng) {
        opts = opts || {};
        var count = opts.count === undefined ? (rng || faeNoRng()).d2d6('2к6 багбиров') : wholeCount(opts.count, 'Багбиры');
        return {
            status: 'resolved',
            count: count,
            source: 'Приложение I. Багбир. Встречи',
            note: 'Самостоятельно встречаются группами по 2к6; в гоблинском отряде заменяют десятую часть без доспехов'
        };
    }

    var BESTIARY_SPECIAL = {
        dragon: createDragon,
        anakim: bestiaryAnakim,
        djinn: bestiaryDjinn,
        ifrit: bestiaryIfrit,
        naga: bestiaryNaga,
        hydra: bestiaryHydra,
        roc: rocEncounter,
        griffin: bestiaryGriffin,
        tengu: bestiaryTengu,
        'will-o-wisp': willOWispDisposition,
        'sea-serpent': bestiarySeaSerpent,
        lycanthrope: bestiaryLycanthrope,
        unicorn: bestiaryUnicorn,
        ogre: bestiaryOgre,
        trau: bestiaryTrau,
        changeling: bestiaryChangeling,
        goblin: faePartyHandler('goblin'),
        dwarf: faePartyHandler('dwarf'),
        troll: faePartyHandler('troll'),
        'troll-lord': function () {
            return { status: 'part-of-party', procedure: 'fae.parties.start("troll")', note: 'Владыка входит в отряд по статье «Тролль»; отдельной численности не имеет' };
        },
        'troll-king': function () {
            return { status: 'part-of-party', procedure: 'fae.parties.start("troll")', note: 'Один король на отряд; вводится по усмотрению Рефери и не заменяет владыку' };
        },
        'troll-horse': function () {
            return { status: 'mount', creatureId: 'troll-horse', eligibility: 'king-or-lord-with-more-than-500-silver', introducedByReferee: true };
        },
        fairy: faePartyHandler('fairy'),
        'dark-elf': faePartyHandler('dark-elf'),
        elf: faePartyHandler('elf'),
        'elf-horse': function () {
            return { status: 'mount', creatureId: 'elf-horse', note: 'Дневной свет и железо действуют как на эльфа' };
        },
        bugbear: faeBugbearEncounter
    };

    function bestiarySpecial(id, opts, rng) {
        var handler = BESTIARY_SPECIAL[id];
        if (!handler) {
            return {
                status: 'data-only',
                id: id,
                note: 'Для статьи нет отдельной случайной процедуры; используйте матрицу и решения Рефери',
                record: BESTIARY_BY_ID[id] || null
            };
        }
        return handler(opts || {}, rng);
    }
    // <<< II.4A BESTIARY <<<

    // >>> II.4C LAIRS >>>
    // Приложение I, «Пещерные комплексы фэйри»; Приложение II, «Начертательная
    // магия»; Приложение III, «Что лежит в логове». Только данные и чистые
    // процедуры; публичный UI читает их через PSIU316; геометрическая карта не строится.

    var LAIR_TYPES = {
        'cave-complex': { id: 'cave-complex', name: 'Пещерный комплекс' },
        camp: { id: 'camp', name: 'Открытый лагерь' },
        cave: { id: 'cave', name: 'Пещера' },
        lair: { id: 'lair', name: 'Логово' },
        nest: { id: 'nest', name: 'Гнездо' },
        grove: { id: 'grove', name: 'Роща' },
        settlement: { id: 'settlement', name: 'Стойбище' },
        castle: { id: 'castle', name: 'Замок' },
        city: { id: 'city', name: 'Город' },
        palace: { id: 'palace', name: 'Дворец' },
        domain: { id: 'domain', name: 'Владения' },
        maze: { id: 'maze', name: 'Лабиринт' },
        mine: { id: 'mine', name: 'Рудник' },
        volcano: { id: 'volcano', name: 'Вулкан' },
        ruins: { id: 'ruins', name: 'Руины' },
        grave: { id: 'grave', name: 'Могила' },
        'otherworld-castle': { id: 'otherworld-castle', name: 'Замок Иномирья' }
    };

    function lairType(id) {
        if (!LAIR_TYPES[id]) throw new Error('Неизвестный тип логова: ' + id);
        return Object.assign({}, LAIR_TYPES[id]);
    }

    // Классификация всех статей Приложения I. support:
    // explicit — книга задаёт процедуру; described — описательные черты;
    // referee — логово определяет Рефери; none — логова нет.
    var LAIR_CLASS = {
        dragon: {
            support: 'explicit', types: ['cave', 'nest', 'volcano', 'ruins'],
            population: 'special:dragon', treasure: 'hoard:dragon', structure: 'dragon', discoveryFallback: 'referee',
            note: 'Таблица логова 2к6, состояние хозяина и клад по возрасту; размещение на карте — решение Рефери.'
        },
        anakim: {
            support: 'explicit', types: ['castle'], population: 'special:anakim', treasure: 'hoard:anakim',
            defenses: 'anakim', structure: 'anakim', discoveryFallback: 'referee',
            note: 'Замок: 2к6 грифонов, к6 постоянных Чар Тьмы, пленницы на 8+ (2к6).'
        },
        'astral-corpse': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Астральное существо; логова нет.' },
        alv: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Астральный альв; логова нет.' },
        bugbear: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Багбиры входят в гоблинское логово, отдельного нет.' },
        'will-o-wisp': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Блуждающий дух; логова и сокровищ нет.' },
        goblin: {
            support: 'explicit', types: ['cave-complex', 'camp', 'cave'],
            discovery: { mode: 'encounter', kind: 'd6', lair: [1, 2], label: 'на 1–2 (к6)' },
            population: 'fae:goblin', treasure: 'goblin', structure: 'goblin',
            note: 'В горах и под землёй — пещерный комплекс, иначе лагерь или пещера; в логове к6×30 гоблинов, пятая часть в кожаных доспехах, не менее 15 багбиров, один король.'
        },
        dwarf: {
            support: 'explicit', types: ['cave-complex'], population: 'fae:dwarf', treasure: 'dwarf',
            defenses: 'dwarf', structure: 'dwarf',
            discovery: { mode: 'entrance', kind: 'dwarf-guard', label: 'вход обнаруживают на 1 (к6), если положение неизвестно' },
            note: 'Племя: к6 отрядов стражи и одно великое войско; уровни, тронный зал, охранные Руны.'
        },
        ogre: {
            support: 'explicit', types: ['cave'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[11, 12]], label: 'на 11–12 (2к6)' },
            population: 'special:ogre', treasure: 'special:ogre', structure: 'cave',
            note: 'В логове 11–20 огров, из них 1–10 самок; огров держат отдельно от трау.'
        },
        changeling: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Подменыш живёт среди людей; отдельного логова нет.' },
        trau: {
            support: 'described', types: ['cave'], population: 'special:trau', treasure: 'special:trau', structure: 'cave',
            note: 'Пещеры гор и морских побережий; в тролльем логове двое трау, отдельно от огров.'
        },
        troll: {
            support: 'explicit', types: ['cave-complex'],
            discovery: { mode: 'encounter', kind: 'd6', lair: [1], label: 'на 1 (к6)' },
            population: 'fae:troll', treasure: 'troll', defenses: 'troll', structure: 'troll',
            note: 'Пещерный комплекс; крупное логово — десять владык и двести рядовых; общий клад племени.'
        },
        'troll-horse': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Скакун троллей; отдельного логова нет.' },
        tengu: {
            support: 'explicit', types: ['city'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[4, 5]], label: 'на 4–5 (2к6)' },
            population: 'special:tengu', treasure: 'referee', structure: 'tengu-city',
            note: 'Город среди деревьев на высоте 9–24 м, 40–400 воинов; численность — ориентир Рефери.'
        },
        fairy: {
            support: 'referee', types: ['otherworld-castle'], population: 'fae:fairy', treasure: 'fairy-castle',
            defenses: 'referee', structure: 'castle',
            note: 'Замки Иномирья; полное население книгой не задано. Для казны — вдвое больше бросков, чем для эльфийского замка того же размера.'
        },
        'dark-elf': {
            support: 'explicit', types: ['cave-complex'],
            discovery: { mode: 'encounter', kind: 'd6', lair: [1, 2], label: 'на 1–2 (к6)' },
            population: 'fae:dark-elf', treasure: 'referee', structure: 'dark-elf',
            note: 'Логово по образцу гоблинского комплекса; 30–180 свартальвов, десятая часть в кольчугах; магии нет.'
        },
        elf: {
            support: 'explicit', types: ['castle'], population: 'fae:elf', treasure: 'elf-castle',
            defenses: 'referee', structure: 'castle',
            discovery: { mode: 'entrance', kind: 'elf-castle', label: 'замок обнаруживают на 2 или 12 (2к6), при Заклинателе — на 8+' },
            note: 'Полное население замка книгой не задано; сокровища замка — Приложение III с числом бросков от Рефери.'
        },
        'elf-horse': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Эльфийский конь; отдельного логова нет.' },
        al: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Ал; отдельного логова нет.' },
        ghoul: {
            support: 'explicit', types: ['cave', 'lair'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[4, 5]], terrain: ['desert'], label: 'в пустыне на 4–5 (2к6)' },
            population: 'special:ghoul', treasure: 'hoard:ghoul', structure: 'cave',
            note: 'Пещера или нора с 20–120 гулями; в логове один клад джинна первой ступени.'
        },
        djinn: {
            support: 'explicit', types: ['cave', 'castle'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[4, 5]], terrain: ['forest', 'swamp'], label: 'в лесу или на болоте на 4–5 (2к6)' },
            population: 'special:djinn', treasure: 'hoard:djinn', defenses: 'djinn', structure: 'djinn-lair',
            note: 'Пещера: к3 джинна и к3 клада. Замок: 1–10 обычных джиннов, один повелитель, к6 постоянных Чар (Ветер 1–4, Вдохновение 5–6).'
        },
        ifrit: {
            support: 'explicit', types: ['cave'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[7, 8]], terrain: ['desert'], label: 'в пустыне на 7–8 (2к6)' },
            population: 'special:ifrit', treasure: 'hoard:ifrit', defenses: 'ifrit', structure: 'ifrit-cave',
            note: 'Пещера защищена к6+4 постоянными Чарами; заточение на 8+ (2к6) умножает ранения, ПН и сокровища одним к6.'
        },
        naga: {
            support: 'explicit', types: ['palace'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[11, 12]], context: 'shore', label: 'на берегу тихого озера или бухты на 11–12 (2к6)' },
            population: 'special:naga', treasure: 'special:naga', structure: 'palace',
            note: 'Подводный дворец с к6 нагами; самоцвет во лбу каждой наги отдельно от кладов.'
        },
        rakshasa: {
            support: 'explicit', types: ['lair'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[11, 12]], label: 'на 11–12 (2к6)' },
            population: 'special:rakshasa', treasure: 'hoard:rakshasa', structure: 'lair',
            note: 'В логове втрое больше ракшасов; один вдвое крупнее и выдерживает 6 ранений; один клад джинна.'
        },
        tigbanua: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Логова и сокровищ нет.' },
        hamadryad: {
            support: 'described', types: ['grove'], population: 'special:hamadryad', treasure: 'none', structure: 'grove',
            note: 'Роща: в пределах 30 м от центра к6 дубов; сокровищ нет.'
        },
        dryad: {
            support: 'described', types: ['grove'], population: 'special:dryad', treasure: 'caches:2', structure: 'grove',
            note: 'В роще к6 дриад; спутники: воин (4–5) или к6 сатиров (2–7); на 8+ (2к6) два броска сокровищ.'
        },
        unicorn: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Логова нет; рог-аликорн — предмет, не клад.' },
        centaur: {
            support: 'explicit', types: ['settlement'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[2, 3], [6, 12]], label: 'к6 мужчин вне стойбища только на 4–5 (2к6)' },
            population: 'special:centaur', treasure: 'caches:1', structure: 'settlement',
            note: 'Стойбище: к6 мужчин, 2к6 женщин, к6 детей; три отдельных броска 2к6; один бросок сокровищ.'
        },
        leshy: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Лесной дух; логова нет.' },
        minotaur: {
            support: 'described', types: ['lair', 'maze'], population: 'single', treasure: 'caches:1', structure: 'lair',
            note: 'Лес, горы, подземелья или рукотворный лабиринт; в логове нападает всегда; на 4–5 (2к6) один бросок сокровищ.'
        },
        nymph: {
            support: 'described', types: ['domain', 'palace'], population: 'special:nymph', treasure: 'caches:3', structure: 'domain',
            note: 'Свои владения; нереиды — подводные замки. к3 нимфы, спутники; на 7–8 (2к6) три броска сокровищ один раз за встречу.'
        },
        satyr: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Логова нет; единственное имущество — свирель.' },
        cyclops: {
            support: 'described', types: ['cave'], population: 'special:cyclops', treasure: 'special:cyclops', structure: 'cave',
            note: 'Пещера и стадо 10–100 овец; два броска сокровищ.'
        },
        aspidochelone: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Остров-существо; логова нет.' },
        vampire: {
            support: 'described', types: ['grave'], population: 'single', treasure: 'referee', structure: 'grave',
            note: 'Собственная могила; сокровищ и населения книга не задаёт.'
        },
        basilisk: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Логова нет.' },
        hydra: {
            support: 'explicit', types: ['lair'], population: 'special:hydra', treasure: 'none', structure: 'hydra',
            note: 'Встречается только в логове; одно существо с девятью головами, не население из девяти монстров.'
        },
        hippogriff: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Гнезда и сокровищ статья не задаёт.' },
        griffin: {
            support: 'explicit', types: ['nest'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[7, 8]], terrain: ['forest', 'mountains'], label: 'в лесу или горах на 7–8 (2к6)' },
            population: 'special:griffin', treasure: 'griffin', structure: 'griffin-nest',
            note: 'В гнезде число удваивается; в горах на 4–5 (2к6) гнездо у входа в рудник; к6 бросков сокровищ.'
        },
        'hydra-spawn': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Создаются обрядом; логова и сокровищ нет.' },
        'ceryneian-hind': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Логова нет; рога — личная добыча.' },
        lycanthrope: {
            support: 'explicit', types: ['lair'],
            discovery: { mode: 'encounter', kind: '2d6', ranges: [[11, 12]], label: 'на 11–12 (2к6)' },
            population: 'special:lycanthrope', treasure: 'special:lycanthrope', structure: 'lair',
            note: 'В логове по 10–100 бронзовых на каждого оборотня; при себе сокровищ не носят.'
        },
        'sea-serpent': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Морское существо; логова нет.' },
        'nemean-lion': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Логова и клада нет.' },
        roc: {
            support: 'explicit', types: ['nest'], population: 'special:roc', treasure: 'roc-gems', structure: 'roc-nest',
            note: 'Гнездо пары; яйца, птенцы и сокровища сохраняются как уже сгенерированные результаты.'
        },
        'stymphalian-bird': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Логова нет.' },
        sphinx: {
            support: 'described', types: ['lair'], population: 'special:sphinx', treasure: 'caches:1', structure: 'lair',
            note: 'Пустыни и горы; на 4–5 (2к6) один бросок сокровищ. Загадка и бой — вне модели логова.'
        },
        chimera: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Логова и сокровищ статья не задаёт.' },
        aitvaras: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Домашний дух; логова нет.' },
        salamander: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стихийный дух; логова нет.' },
        'magma-lizard': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стихийный дух; логова нет.' },
        sylph: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стихийный дух; логова нет.' },
        thunderbird: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стихийный дух; логова нет.' },
        undine: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стихийный дух; логова нет.' },
        'kin-mymidon': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стихийный дух; логова нет.' },
        gnome: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стихийный дух; логова нет.' },
        'son-of-gaia': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стихийный дух; логова нет.' },
        etetraum: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Астральный дух; логова нет.' },
        'astral-well': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Астральный дух; логова нет.' },
        wolf: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; отдельного логова книга не задаёт.' },
        viper: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        hippocamp: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        boar: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        'goat-sheep': { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Стадо при циклопе; собственного логова нет.' },
        lion: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        horse: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Табун; логова нет.' },
        bear: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        mule: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        monkey: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        pegasus: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        python: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        tiger: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        aurochs: { support: 'none', types: [], population: 'none', treasure: 'none', note: 'Зверь; логова нет.' },
        human: {
            support: 'referee', types: ['settlement', 'camp', 'castle'], population: 'referee', treasure: 'referee',
            structure: 'settlement', note: 'Жилище человека и его имущество определяет Рефери; «Что при человеке» применяется отдельно.'
        },
        'human-soldiers': { support: 'referee', types: ['camp'], population: 'referee', treasure: 'referee', structure: 'camp', note: 'Военный лагерь книгой не описан; Рефери.' },
        'human-bandits': { support: 'referee', types: ['camp'], population: 'referee', treasure: 'referee', structure: 'camp', note: 'Разбойничий лагерь книгой не описан; Рефери.' },
        'human-peasants': { support: 'referee', types: ['settlement'], population: 'referee', treasure: 'referee', structure: 'settlement', note: 'Поселение и имущество — Рефери.' },
        'human-spellcaster': { support: 'referee', types: ['lair'], population: 'referee', treasure: 'referee', structure: 'lair', note: 'Жилище Заклинателя книгой не описано; Рефери.' }
    };

    for (const id of ['asrai','afanc','beithir','norggen','green-hound','rotting-hound','giant-spider',
                      'ghost','animated-dead','barrow-dead','edimmu','stone-automaton']) {
        LAIR_CLASS[id] = {support:'none',types:[],population:'none',treasure:'none',note:'Отдельная процедура не задана.'};
    }

    var LAIR_VARIANT_OF = {
        'dragon-great': 'dragon',
        'troll-lord': 'troll',
        'troll-king': 'troll',
        'unicorn-goat': 'unicorn',
        'unicorn-horse': 'unicorn',
        'unicorn-ktesias': 'unicorn',
        'unicorn-oryx': 'unicorn',
        'nymph-nereid': 'nymph',
        'nymph-oread': 'nymph',
        'nymph-naiad': 'nymph',
        'lycanthrope-human': 'lycanthrope',
        'lycanthrope-wolf': 'lycanthrope',
        'lycanthrope-bear': 'lycanthrope',
        'lycanthrope-lion': 'lycanthrope',
        'sea-serpent-small': 'sea-serpent',
        'sea-serpent-common': 'sea-serpent',
        'sea-serpent-giant': 'sea-serpent',
        'roc-female': 'roc',
        'roc-male': 'roc',
        'sphinx-beast': 'sphinx',
        goat: 'goat-sheep',
        sheep: 'goat-sheep',
        'monkey-male': 'monkey',
        'monkey-female': 'monkey',
        'aurochs-bull': 'aurochs',
        'aurochs-cow': 'aurochs',
        'mule-packed': 'mule',
        'human-hunter': 'human',
        'human-woodcutter': 'human',
        'human-shepherd': 'human',
        'human-drover': 'human',
        'human-guide': 'human',
        'human-caravan': 'human-peasants',
        'human-fishermen': 'human',
        'human-ferryman': 'human'
    };

    function lairBaseId(articleId) {
        if (LAIR_CLASS[articleId]) return articleId;
        if (LAIR_VARIANT_OF[articleId]) return LAIR_VARIANT_OF[articleId];
        throw new Error('Нет классификации логова для статьи: ' + articleId);
    }

    function lairClass(articleId) {
        var base = lairBaseId(articleId);
        var out = Object.assign({}, LAIR_CLASS[base]);
        out.id = articleId;
        out.baseId = base;
        out.variantOf = LAIR_VARIANT_OF[articleId] || null;
        return out;
    }

    var LAIR_NOT_APPLICABLE_VARIANTS = {
        'dragon-great': true,
        'troll-lord': true,
        'troll-king': true,
        'unicorn-goat': true,
        'unicorn-horse': true,
        'unicorn-ktesias': true,
        'unicorn-oryx': true,
        'nymph-oread': true,
        'nymph-naiad': true,
        'lycanthrope-human': true,
        'lycanthrope-wolf': true,
        'lycanthrope-bear': true,
        'lycanthrope-lion': true,
        'sea-serpent-small': true,
        'sea-serpent-common': true,
        'sea-serpent-giant': true,
        'roc-female': true,
        'roc-male': true,
        goat: true,
        sheep: true,
        'monkey-male': true,
        'monkey-female': true,
        'aurochs-bull': true,
        'aurochs-cow': true,
        'mule-packed': true,
        'human-hunter': true,
        'human-woodcutter': true,
        'human-shepherd': true,
        'human-drover': true,
        'human-guide': true,
        'human-caravan': true,
        'human-fishermen': true,
        'human-ferryman': true
    };

    function lairCoverage() {
        return REGISTRY_LIST.map(function (entry) {
            var cls = lairClass(entry.id);
            return {
                id: entry.id,
                name: entry.name,
                group: entry.group,
                support: LAIR_NOT_APPLICABLE_VARIANTS[entry.id] ? 'not-applicable' : cls.support,
                types: (cls.types || []).slice(),
                variantOf: cls.variantOf,
                discovery: cls.discovery || null,
                population: cls.population,
                treasure: cls.treasure,
                defenses: cls.defenses || null,
                structure: cls.structure || null,
                note: cls.note || null,
                source: entry.source
            };
        });
    }

    function lairArticle(articleId) {
        if (!REGISTRY[articleId]) throw new Error('Неизвестная статья: ' + articleId);
        var cls = lairClass(articleId);
        return {
            id: articleId,
            name: REGISTRY[articleId].name,
            group: REGISTRY[articleId].group,
            support: LAIR_NOT_APPLICABLE_VARIANTS[articleId] ? 'not-applicable' : cls.support,
            types: (cls.types || []).slice(),
            variantOf: cls.variantOf,
            discovery: cls.discovery || null,
            population: cls.population,
            treasure: cls.treasure,
            defenses: cls.defenses || null,
            structure: cls.structure || null,
            note: cls.note || null,
            source: REGISTRY[articleId].source
        };
    }

    function lairDiscovery(articleId, opts, rng) {
        opts = opts || {};
        var cls = lairClass(articleId);
        var mode = opts.mode || 'encounter';
        if (['encounter', 'entrance', 'prepare', 'visit'].indexOf(mode) < 0) {
            throw new Error('Неизвестный режим обнаружения логова: ' + mode);
        }
        var source = (REGISTRY[articleId] || {}).source || 'Приложение I';
        if (mode === 'prepare') {
            return { status: 'prepared', articleId: articleId, mode: mode, inLair: true, rng: false, note: 'Подготовка логова не повторяет проверку встречи', source: source };
        }
        if (mode === 'visit') {
            return { status: 'known', articleId: articleId, mode: mode, inLair: true, rng: false, note: 'Посещение известного логова не бросается', source: source };
        }
        if (cls.support === 'none') {
            return { status: 'not-applicable', articleId: articleId, mode: mode, inLair: false, rng: false, note: 'Книга не задаёт логова', source: source };
        }
        if (cls.support === 'referee' && !cls.discovery) {
            return { status: 'referee', articleId: articleId, mode: mode, inLair: null, rng: false, note: 'Нет нормативной процедуры; логово определяет Рефери', source: source };
        }
        var discovery = cls.discovery;
        if (!discovery) {
            if (cls.discoveryFallback === 'referee' || mode === 'entrance') {
                return { status: 'referee', articleId: articleId, mode: mode, inLair: null, rng: false, note: 'Книга не задаёт случайного обнаружения входа; Рефери', source: source };
            }
            return { status: 'described', articleId: articleId, mode: mode, inLair: true, rng: false, note: 'Логово описано статьёй без проверки встречи', source: source };
        }
        if (discovery.mode === 'encounter' && mode !== 'encounter') {
            return { status: 'referee', articleId: articleId, mode: mode, inLair: null, rng: false, note: 'Для этого события книга даёт только проверку встречи', source: source, discovery: discovery };
        }
        if (discovery.mode === 'entrance' && mode !== 'entrance') {
            return { status: 'referee', articleId: articleId, mode: mode, inLair: null, rng: false, note: 'Обнаружение входа отличается от встречи в логове', source: source, discovery: discovery };
        }
        if (discovery.terrain && opts.terrain && discovery.terrain.indexOf(opts.terrain) < 0) {
            return { status: 'impossible', articleId: articleId, mode: mode, inLair: false, rng: false, note: 'В этой местности логово не встречается', source: source };
        }
        if (discovery.context === 'shore' && opts.shore === false)
            return {status:'impossible', articleId, mode, inLair:false, rng:false, source, note:'Вне берега тихого озера или бухты дворца нет.'};
        if (discovery.context === 'shore' && opts.shore === undefined) {
            return { status: 'needs-context', code: 'shore-required', articleId: articleId, mode: mode, note: 'Нужно указать, что встреча происходит на берегу тихого озера или бухты', source: source };
        }
        if (discovery.terrain && !opts.terrain) {
            return { status: 'needs-context', code: 'terrain-required', articleId: articleId, mode: mode, note: 'Нужно указать местность', source: source };
        }
        if (discovery.kind === 'elf-castle') {
            if (opts.spellcaster === undefined) {
                return { status: 'needs-context', code: 'spellcaster-required', articleId: articleId, mode: mode, note: 'Нужно знать, есть ли среди путников Заклинатель', source: source };
            }
            var sum = opts.roll === undefined ? (rng ? rng.d2d6('2к6 обнаружения эльфийского замка') : null) : opts.roll;
            if (sum === null) return { status: 'needs-rng', articleId: articleId, mode: mode, note: 'Нужен бросок 2к6', source: source };
            if (!isWholeNumber(sum) || sum < 2 || sum > 12) throw new Error('Сумма 2к6 вне диапазона: ' + sum);
            var found = opts.spellcaster ? sum >= 8 : (sum === 2 || sum === 12);
            return { status: found ? 'entrance-found' : 'not-found', articleId: articleId, mode: mode, inLair: false, rng: opts.roll === undefined, roll: sum, found: found, threshold: opts.spellcaster ? 8 : '2/12', source: source };
        }
        if (discovery.kind === 'dwarf-guard') {
            if (opts.positionKnown) {
                return { status: 'known', articleId: articleId, mode: mode, inLair: true, rng: false, note: 'Положение входа известно', source: source };
            }
            var face = opts.roll === undefined ? (rng ? rng.d6('к6 обнаружения входа дварфов') : null) : opts.roll;
            if (face === null) return { status: 'needs-rng', articleId: articleId, mode: mode, note: 'Нужен бросок к6', source: source };
            assertFace(face, 6);
            return { status: face === 1 ? 'entrance-found' : 'not-found', articleId: articleId, mode: mode, inLair: false, rng: opts.roll === undefined, roll: face, found: face === 1, threshold: 1, source: source };
        }
        if (discovery.kind === 'd6') {
            var d6 = opts.roll === undefined ? (rng ? rng.d6('к6 логова') : null) : opts.roll;
            if (d6 === null) return { status: 'needs-rng', articleId: articleId, mode: mode, note: 'Нужен бросок к6', source: source };
            assertFace(d6, 6);
            var hit = discovery.lair.indexOf(d6) >= 0;
            return { status: hit ? 'in-lair' : 'outside', articleId: articleId, mode: mode, inLair: hit, rng: opts.roll === undefined, roll: d6, source: source };
        }
        var two = opts.roll === undefined ? (rng ? rng.d2d6('2к6 логова') : null) : opts.roll;
        if (two === null) return { status: 'needs-rng', articleId: articleId, mode: mode, note: 'Нужен бросок 2к6', source: source };
        if (!isWholeNumber(two) || two < 2 || two > 12) throw new Error('Сумма 2к6 вне диапазона: ' + two);
        var inLair = discovery.ranges.some(function (r) { return two >= r[0] && two <= r[1]; });
        return { status: inLair ? 'in-lair' : 'outside', articleId: articleId, mode: mode, inLair: inLair, rng: opts.roll === undefined, roll: two, source: source };
    }

    // ---------- population ledger ----------

    function lairClone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function lairRole(part, index) {
        // Missing optional fields retain their legacy defaults; supplied facts stay exact.
        part = lairClone(part);
        var role = Object.assign({
            creatureId: null, category: null, armor: null, equipment: null, magic: null,
            rank: null, wounds: null, pn: null, trapped: null, multiplier: null,
            dragon: null, gem: null, heads: null, note: null
        }, part);
        role.key = part.key || part.role || ('role-' + (index + 1));
        role.label = part.label || part.name || part.key || ('Роль ' + (index + 1));
        role.count = wholeCount(part.count, part.label || part.key || 'Численность');
        role.includedInTotal = part.includedInTotal === undefined ? true : Boolean(part.includedInTotal);
        return role;
    }

    function lairHasLedger(source) {
        return source && typeof source === 'object' && !Array.isArray(source) && ['assigned', 'absent', 'casualties', 'conservation', 'unassigned'].some(function (key) { return key in source; });
    }

    function lairPopulationSource(source) {
        if (!source || typeof source !== 'object' || lairHasLedger(source)) return source;
        var nested = source.population;
        // Numerical/roll summaries cannot supersede parts. A purported ledger is
        // selected even when malformed, so canonical validation must reject it.
        if (Array.isArray(nested) || (nested && typeof nested === 'object' && (lairHasLedger(nested) || 'roles' in nested || 'parts' in nested))) return nested;
        return source;
    }

    function lairPartyFacts(party) {
        var facts = {};
        // These are projections of the canonical roles, not independent inhabitants.
        var projections = ['parts', 'roles', 'population', 'leaders', 'magi', 'allies', 'subordinates', 'mounts', 'separate', 'magicCandidates'];
        Object.keys(party).forEach(function (key) {
            if (projections.indexOf(key) < 0) facts[key] = party[key];
        });
        ['engaged', 'remainder'].forEach(function (key) {
            if (facts[key] && typeof facts[key] === 'object') facts[key] = lairPartyFacts(facts[key]);
        });
        return lairClone(facts);
    }

    function lairMergePartyFacts(recorded, added) {
        if (recorded === undefined) return added;
        // Fill missing fields in nested objects. Recorded arrays and scalar values take precedence.
        if (recorded === null || added === null ||
            typeof recorded !== 'object' || typeof added !== 'object' ||
            Array.isArray(recorded) || Array.isArray(added)) return recorded;
        var merged = { ...recorded, ...added };
        Object.keys(recorded).forEach(function (key) {
            if (Object.prototype.hasOwnProperty.call(added, key)) {
                merged[key] = lairMergePartyFacts(recorded[key], added[key]);
            }
        });
        return merged;
    }

    function lairPopulationFacts(pop, source) {
        if (!source || Array.isArray(source) || lairHasLedger(source) || !source.kind) return pop;
        pop.meta = pop.meta || {};
        if (source.people && !source.party) {
            pop.meta.party = lairMergePartyFacts(pop.meta.party, lairPartyFacts(source));
        } else {
            if (!pop.meta.encounter) {
                var facts = {};
                Object.keys(source).forEach(function (key) {
                    if (['parts', 'roles', 'population', 'party', 'treasure'].indexOf(key) < 0) facts[key] = source[key];
                });
                pop.meta.encounter = lairClone(facts);
            }
            if (source.party) pop.meta.party = lairMergePartyFacts(pop.meta.party, lairPartyFacts(source.party));
        }
        return pop;
    }

    function lairPopulation(source, meta) {
        var original = source;
        source = lairPopulationSource(source);
        var defaults = { source: 'known', rng: false, note: 'Известное население имеет преимущество перед случайной генерацией' };
        // A recorded ledger is canonical data, not a request to create new roles.
        if (lairHasLedger(source)) {
            var restored = lairClone(source);
            restored.roles = restored.roles || restored.parts;
            if (restored.meta === undefined) restored.meta = Object.assign(defaults, lairClone(meta || {}));
            return lairPopulationFacts(lairRefreshPopulation(restored), original);
        }
        var parts = source && (source.roles || source.parts) ? (source.roles || source.parts) : source;
        if (!Array.isArray(parts)) throw new Error('Население логова должно быть списком ролей или отрядом с parts');
        var roles = parts.map(lairRole);
        var pop = {
            roles: roles,
            total: roles.reduce(function (s, r) { return s + r.count; }, 0),
            assigned: [],
            absent: [],
            meta: Object.assign(defaults, lairClone(meta || {}))
        };
        return lairPopulationFacts(lairRefreshPopulation(pop), original);
    }

    function lairRoleMap(pop) {
        var map = Object.create(null);
        pop.roles.forEach(function (r) { map[r.key] = r; });
        return map;
    }

    function lairAssignedCount(pop, roleKey) {
        return pop.assigned.filter(function (a) { return a.roleKey === roleKey; }).reduce(function (s, a) { return s + a.count; }, 0);
    }

    function lairAbsentCount(pop, roleKey) {
        return pop.absent.filter(function (a) { return a.roleKey === roleKey; }).reduce(function (s, a) { return s + a.count; }, 0);
    }

    function lairRemaining(pop, roleKey) {
        var role = lairRoleMap(pop)[roleKey];
        if (!role) return 0;
        return role.count - lairAssignedCount(pop, roleKey) - lairAbsentCount(pop, roleKey);
    }

    function lairRefreshPopulation(pop) {
        // Validate canonical facts completely before changing any derived cache.
        if (!pop || !Array.isArray(pop.roles) || !Array.isArray(pop.assigned) || !Array.isArray(pop.absent)) throw new Error('Повреждён журнал населения');
        var keys = Object.create(null);
        pop.roles.forEach(function (role) {
            if (!role || typeof role.key !== 'string' || !role.key.length || keys[role.key]) throw new Error('Неверная или повторная роль населения');
            if (!Number.isSafeInteger(role.count) || role.count < 0) throw new Error('Неверная численность роли ' + role.key);
            keys[role.key] = role;
        });
        function validateEntries(entries) {
            if (!Array.isArray(entries)) throw new Error('Повреждены записи журнала населения');
            entries.forEach(function (entry) {
                if (!entry || !Object.prototype.hasOwnProperty.call(keys, entry.roleKey) || !Number.isSafeInteger(entry.count) || entry.count < 0) throw new Error('Неверное распределение населения или ссылка на роль');
            });
        }
        validateEntries(pop.assigned);
        validateEntries(pop.absent);
        if (pop.casualties !== undefined) validateEntries(pop.casualties);
        pop.roles.forEach(function (role) {
            if (lairRemaining(pop, role.key) < 0) throw new Error('Распределение превышает население роли ' + role.key);
        });
        var allTotal = pop.roles.reduce(function (s, r) { return s + r.count; }, 0);
        var total = pop.roles.filter(function (r) { return r.includedInTotal !== false; }).reduce(function (s, r) { return s + r.count; }, 0);
        pop.allTotal = allTotal;
        pop.total = total;
        pop.separateTotal = allTotal - total;
        pop.unassigned = pop.roles.map(function (role) {
            var free = lairRemaining(pop, role.key);
            if (free < 0) throw new Error('Распределение превышает население роли ' + role.key);
            return { roleKey: role.key, label: role.label, count: free, includedInTotal: role.includedInTotal !== false };
        }).filter(function (u) { return u.count > 0; });
        function bucket(included) {
            var assigned = 0;
            var absent = 0;
            var unassigned = 0;
            pop.roles.forEach(function (role) {
                var isIncluded = role.includedInTotal !== false;
                if (isIncluded !== included) return;
                var a = lairAssignedCount(pop, role.key);
                var ab = lairAbsentCount(pop, role.key);
                assigned += a;
                absent += ab;
                unassigned += role.count - a - ab;
            });
            return { assigned: assigned, absent: absent, unassigned: unassigned, total: assigned + absent + unassigned };
        }
        var main = bucket(true);
        var separate = bucket(false);
        pop.conservation = {
            total: total,
            assigned: main.assigned,
            unassigned: main.unassigned,
            absent: main.absent,
            ok: main.assigned + main.unassigned + main.absent === total && separate.assigned + separate.unassigned + separate.absent === pop.separateTotal,
            separate: separate,
            allTotal: allTotal,
            byRole: pop.roles.map(function (role) {
                var a = lairAssignedCount(pop, role.key);
                var ab = lairAbsentCount(pop, role.key);
                return { roleKey: role.key, total: role.count, assigned: a, unassigned: role.count - a - ab, absent: ab, includedInTotal: role.includedInTotal !== false };
            })
        };
        pop.byRole = {};
        pop.roles.forEach(function (role) { pop.byRole[role.key] = role.count; });
        return pop;
    }

    function lairAllocate(pop, posts) {
        var out = lairClone(pop);
        lairRefreshPopulation(out);
        var allocations = [];
        var shortages = [];
        var requests = Object.create(null);
        (posts || []).forEach(function (post, index) {
            if (!post || !post.roleKey) throw new Error('Пост охраны должен указывать roleKey');
            var requested = wholeCount(post.count, post.label || post.id || 'Пост');
            var id = post.id || ('post-' + (index + 1));
            var previous = requests[id];
            var recorded = out.assigned.filter(function (a) { return (a.postId || a.id) === id; });
            var existing = recorded[0];
            var conflictingRequest = previous && (previous.roleKey !== post.roleKey || previous.count !== requested);
            var matchesExisting = !existing || (existing.roleKey === post.roleKey &&
                (existing.count === requested || (existing.count < requested && existing.requested === requested)));
            if (conflictingRequest || recorded.length > 1 || !matchesExisting) {
                var message = 'Пост ' + id + ': несовместимые назначения или решения об охране';
                var error = new Error('Конфликт охраны: требуется согласование Рефери. ' + message);
                error.code = 'guard-allocation-conflict';
                error.conflicts = [{ code: error.code, postId: id, roleKey: post.roleKey, requested: requested, existing: lairClone(recorded), message: message }];
                throw error;
            }
            if (previous) return;
            requests[id] = { roleKey: post.roleKey, count: requested };
            if (requested === 0 && !existing) return;
            var used = existing ? existing.count : Math.min(requested, lairRemaining(out, post.roleKey));
            if (!existing && used > 0) {
                var assignmentId = id;
                var suffix = 2;
                while (out.assigned.some(function (a) { return a.id === assignmentId; })) assignmentId = id + '-assignment-' + suffix++;
                existing = {
                    id: assignmentId,
                    postId: id,
                    postLabel: post.label || id,
                    roleKey: post.roleKey,
                    count: used,
                    requested: requested
                };
                out.assigned.push(existing);
            }
            if (existing) allocations.push(Object.assign({}, existing, { postId: existing.postId || id, label: existing.postLabel || post.label || id }));
            if (used < requested) {
                shortages.push({
                    id: id,
                    label: post.label || id,
                    roleKey: post.roleKey,
                    requested: requested,
                    allocated: used,
                    shortfall: requested - used,
                    note: 'Недостающих не создаём; используется действительное население'
                });
            }
        });
        lairRefreshPopulation(out);
        return { population: out, allocations: allocations, shortages: shortages };
    }

    function lairGuardAssignments(pop) {
        return pop.assigned.map(function (a) { return Object.assign({}, a, { postId: a.postId || a.id, label: a.postLabel || a.postId || a.id }); });
    }

    function lairConservation(pop) {
        lairRefreshPopulation(pop);
        return pop.conservation;
    }

    // ---------- guard Rune patterns ----------

    var LAIR_BENEFICIAL_RUNES = ['rune-might', 'rune-invulnerability', 'rune-foresight'];

    function lairGuardTable(people, total, branch) {
        var rune = faeGuardRune(people, total, branch);
        var entry = FAE_BY_ID[rune.id];
        return {
            id: rune.id,
            rune: rune.id,
            name: rune.name,
            cost: entry.cost,
            prep: entry.prep,
            save: entry.save,
            source: 'Пещерные комплексы фэйри. Охранные Руны (fae.guardRune)'
        };
    }

    function lairRuneCapacity(master) {
        var focuses = (master.focuses || []).filter(function (f) { return f.status !== 'ended'; }).reduce(function (s, f) { return s + f.cost; }, 0);
        var patterns = (master.patterns || []).filter(function (p) { return p.status === 'charged'; }).reduce(function (s, p) { return s + p.cost; }, 0);
        return {
            masterId: master.id,
            limit: master.limit,
            tension: master.tension || 0,
            focusCost: focuses,
            patternCost: patterns,
            available: master.limit - focuses - patterns,
            note: 'Доступная ёмкость не равна накопленному Напряжению'
        };
    }

    function lairCreateMaster(opts) {
        opts = opts || {};
        return {
            id: opts.id || 'master-1',
            name: opts.name || opts.id || 'Мастер',
            people: opts.people || null,
            role: opts.role || null,
            limit: wholeCount(opts.limit === undefined ? 12 : opts.limit, 'Предел Напряжения'),
            tension: wholeCount(opts.tension === undefined ? 0 : opts.tension, 'Напряжение'),
            knownRunes: (opts.knownRunes || []).slice(),
            knownSongs: (opts.knownSongs || []).slice(),
            permanentMastery: Boolean(opts.permanentMastery),
            focuses: lairClone(opts.focuses || []),
            patterns: lairClone(opts.patterns || []),
            note: opts.note || null
        };
    }

    function lairPatternIncomplete(reason, detail) {
        return {
            status: 'incomplete',
            code: reason,
            reason: detail || reason,
            note: 'Незавершённый узор не считается действующей защитой'
        };
    }

    function lairCreatePattern(opts) {
        opts = opts || {};
        var rune = FAE_BY_ID[opts.runeId];
        if (!rune) return lairPatternIncomplete('unknown-rune', 'Неизвестная Руна: ' + opts.runeId);
        var master = opts.master || null;
        var mode = opts.mode || 'guard';
        if (['guard', 'permanent-focus'].indexOf(mode) < 0) throw new Error('Неизвестный режим узора: ' + mode);
        var pattern = {
            id: opts.id || ('pattern-' + (opts.sequence || 1)),
            runeId: rune.id,
            name: rune.name,
            cost: rune.cost,
            prep: rune.prep,
            save: rune.save,
            duration: rune.duration,
            effect: {
                name: rune.name,
                save: rune.save,
                duration: rune.duration,
                special: (rune.special || []).slice()
            },
            mode: mode,
            status: 'incomplete',
            assignedCost: rune.cost,
            preparation: {
                rounds: rune.prep,
                tension: rune.cost,
                note: 'Полное фактическое Напряжение обычной подготовки; назначенная стоимость учитывается отдельно'
            },
            carrier: opts.carrier || null,
            focus: opts.focus || null,
            protectedArea: opts.protectedArea || null,
            protectedCreatures: (opts.protectedCreatures || []).slice(),
            validTargets: opts.validTargets || null,
            trigger: opts.trigger || null,
            creator: opts.creator || (master ? master.id : null),
            lastChargingMaster: null,
            authorizedMaintainers: (opts.authorizedMaintainers || []).slice(),
            defenders: (opts.defenders || []).slice(),
            trap: opts.trap || null,
            charge: 0,
            history: [],
            source: 'Начертательная магия и постоянное зачарование. Одноразовые охранные узоры'
        };
        if (mode === 'permanent-focus') {
            if (!master) return Object.assign(pattern, lairPatternIncomplete('master-required', 'Постоянный фокус учитывается за создателем'));
            if (!master.permanentMastery) return Object.assign(pattern, lairPatternIncomplete('permanent-mastery-required', 'Нужно мастерство постоянного зачарования'));
        } else if (!master) {
            return Object.assign(pattern, lairPatternIncomplete('master-required', 'Новую Руну создаёт мастер, знающий её'));
        }
        if (master && master.knownRunes.indexOf(rune.id) < 0) {
            return Object.assign(pattern, lairPatternIncomplete('unknown-rune', 'Мастер не знает эту Руну; новая Руна не создаётся'));
        }
        if (rune.id === 'rune-traps') {
            if (!opts.trap || opts.trap.exists !== true) {
                return Object.assign(pattern, lairPatternIncomplete('missing-mechanical-trap', 'Для Руны Ловушек нужен существующий механизм'));
            }
            if (opts.trap.mechanical !== true) {
                return Object.assign(pattern, lairPatternIncomplete('trap-not-mechanical', 'Руна маскирует механизм, а не создаёт его'));
            }
            pattern.trap = {
                exists: true,
                mechanical: true,
                description: opts.trap.description || null,
                resetable: opts.trap.resetable === undefined ? true : Boolean(opts.trap.resetable),
                intentionDetection: false,
                resets: 0,
                note: 'Механизм не получает магического распознавания намерений; Руна только маскирует его'
            };
        }
        if (LAIR_BENEFICIAL_RUNES.indexOf(rune.id) >= 0) {
            if (!pattern.defenders.length) {
                return Object.assign(pattern, lairPatternIncomplete('missing-defenders', 'Для благоприятной Руны нужны заранее указанные защитники'));
            }
            if (!pattern.trigger) {
                return Object.assign(pattern, lairPatternIncomplete('missing-trigger', 'Для благоприятной Руны нужно условие срабатывания'));
            }
        }
        if (!pattern.trigger) {
            return Object.assign(pattern, lairPatternIncomplete('missing-trigger', 'Не задано условие срабатывания'));
        }
        pattern.status = 'charged';
        pattern.charge = 1;
        pattern.history.push({ event: 'created', master: master ? master.id : null, mode: mode });
        return pattern;
    }

    function lairAttachPattern(master, pattern, opts) {
        opts = opts || {};
        if (!master) throw new Error('Нужен мастер');
        if (pattern.status === 'incomplete') return { status: 'incomplete', pattern: pattern, master: master, note: 'Незавершённый узор не занимает ёмкость' };
        if ((master.patterns || []).some(function (p) { return p.id === pattern.id && p.status === 'charged'; })) {
            return { status: 'already-attached', pattern: pattern, master: master, note: 'Узор уже учитывается за этим мастером' };
        }
        var capacity = lairRuneCapacity(master);
        if (capacity.available < pattern.cost) {
            return {
                status: 'no-capacity',
                pattern: pattern,
                master: master,
                available: capacity.available,
                required: pattern.cost,
                note: 'Недостаточно доступной ёмкости; существующие защиты сохраняются'
            };
        }
        var copy = lairClone(pattern);
        copy.occupiedBy = master.id;
        copy.lastChargingMaster = master.id;
        copy.history.push({ event: 'attached', master: master.id, cost: copy.cost });
        master.patterns = (master.patterns || []).concat([copy]);
        return { status: 'attached', pattern: copy, master: master, capacity: lairRuneCapacity(master) };
    }

    function lairPatternFromTable(people, placement, total, branch, opts) {
        var rune = lairGuardTable(people, total, branch);
        var pattern = lairCreatePattern(Object.assign({
            runeId: rune.id,
            mode: 'guard',
            trigger: opts && opts.trigger ? opts.trigger : 'нарушитель в охраняемой области',
            carrier: opts && opts.carrier ? opts.carrier : 'structure',
            protectedArea: opts && opts.protectedArea ? opts.protectedArea : placement,
            validTargets: opts && opts.validTargets ? opts.validTargets : 'враги охраняемого'
        }, opts || {}));
        pattern.table = { people: people, total: total, branch: branch || null };
        pattern.placement = placement;
        return pattern;
    }

    function lairDoorCheck(total) {
        if (!isWholeNumber(total) || total < 2 || total > 12) throw new Error('Нужна сумма 2к6: ' + total);
        return { roll: total, rune: total >= 4 && total <= 5, rule: 'дверь помещения: 4–5 (2к6)' };
    }

    function lairIntersectionCheck(total) {
        if (!isWholeNumber(total) || total < 2 || total > 12) throw new Error('Нужна сумма 2к6: ' + total);
        return { roll: total, rune: total >= 8, rule: 'перекрёсток: 8+ (2к6)' };
    }

    // ---------- population sources ----------

    function lairPartyPopulation(party, meta) {
        if (!party) throw new Error('Нужен отряд');
        var source = lairPopulationSource(party);
        var metaInfo = Object.assign({ source: 'fae-party', rng: false, partyKind: party.kind, partyPeople: party.people }, meta || {});
        var population = source !== party || lairHasLedger(source) ? lairPopulation(party, metaInfo) : null;
        if (!population && !Array.isArray(source) && !source.parts && !source.roles) {
            return {
                status: party.status || 'needs-decision',
                party: party,
                needsBuild: true,
                decisions: party.decisions || [],
                issues: party.issues || [],
                source: party.source || null
            };
        }
        if (party.status && party.status !== 'ready' && party.status !== 'resolved' && !lairHasLedger(source)) {
            return { status: party.status, party: party, decisions: party.decisions || [], issues: party.issues || [], source: party.source || null };
        }
        return {
            status: 'ready',
            population: population || lairPopulation(party, metaInfo),
            party: lairClone(party),
            generated: !lairHasLedger(source),
            decisions: [],
            issues: lairClone(party.issues || [])
        };
    }

    function lairSinglePopulation(articleId, opts, extra) {
        var entry = REGISTRY[articleId];
        var role = {
            key: articleId,
            label: entry ? entry.name : articleId,
            count: 1,
            creatureId: articleId,
            category: 'leaders',
            note: (extra && extra.note) || null
        };
        if (extra) Object.keys(extra).forEach(function (k) { if (k !== 'note') role[k] = extra[k]; });
        return { status: 'ready', population: lairPopulation([role], { source: 'single', rng: false }), generated: false, decisions: [], issues: [] };
    }

    function lairFaePopulation(articleId, opts, rng) {
        var cls = lairClass(articleId);
        var people = cls.population.slice('fae:'.length);
        var party;
        if (people === 'goblin') {
            party = FAE_POPULATIONS.goblin({ population: opts.populationNumber, bugbears: opts.bugbears, opponents: opts.opponents }, rng);
        } else if (people === 'dwarf') {
            party = FAE_POPULATIONS.dwarf({ guardParties: opts.guardParties }, rng);
        } else if (people === 'troll') {
            party = FAE_POPULATIONS.trollLair({
                largeLair: opts.largeLair,
                kind: opts.kind,
                tribeSum: opts.tribeSum,
                tribeExtra: opts.tribeExtra,
                lords: opts.lords,
                rankAndFile: opts.rankAndFile,
                king: opts.king,
                lairOgres: opts.lairOgres
            }, rng);
            if (party.status === 'ready') {
                var built = faeFinishParty(party, {});
                return lairPartyPopulation(built, { source: 'fae-population', knownPopulation: false });
            }
            return lairPartyPopulation(party);
        } else if (people === 'dark-elf') {
            party = faeStartParty('dark-elf', { location: 'lair', population: opts.populationNumber }, rng);
            return lairPartyPopulation(party, { source: 'fae-population' });
        } else if (people === 'elf') {
            return {
                status: 'needs-decision',
                reason: 'no-population-procedure',
                decisions: [{ id: 'castlePopulation', label: 'Полное население эльфийского замка', kind: 'count', min: 1, max: null, note: 'Книга не задаёт; встреченный отряд не равен населению' }],
                unresolved: [],
                source: 'Приложение I. Эльф. Замок'
            };
        } else if (people === 'fairy') {
            return {
                status: 'needs-decision',
                reason: 'no-population-procedure',
                decisions: [{ id: 'castlePopulation', label: 'Полное население замка фей', kind: 'count', min: 1, max: null, note: 'Книга не задаёт; встреченный отряд не равен населению' }],
                unresolved: [],
                source: 'Приложение I. Фея. Иномирье'
            };
        } else {
            throw new Error('Нет источника населения для народа: ' + people);
        }
        return lairPartyPopulation(party, { source: 'fae-population' });
    }

    function lairSpecialPopulation(articleId, opts, rng) {
        opts = opts || {};
        var base = lairBaseId(articleId);
        var out = { status: 'ready', generated: true, decisions: [], issues: [], rolled: {} };
        function decision(id, label, min, max, note) {
            out.decisions.push({ id: id, label: label, kind: 'count', min: min, max: max, note: note || null });
        }
        function knownNumber(value, label) {
            return value !== undefined && value !== null ? wholeCount(value, label) : null;
        }
        if (base === 'anakim') {
            var anakim = bestiaryAnakim({
                location: 'castle',
                int: opts.int,
                weaponEnchanted: false,
                armorEnchanted: false,
                griffins: opts.griffins,
                captives: opts.captives
            }, rng);
            out.rolled.int = anakim.int;
            out.rolled.griffins = anakim.griffins;
            out.rolled.captives = anakim.captives;
            out.roles = [
                { key: 'anakim', label: 'Анаким', count: 1, creatureId: 'anakim', category: 'leaders', magic: { pn: 18, spells: anakim.spells } },
                { key: 'griffins', label: 'Грифоны', count: anakim.griffins, creatureId: 'griffin', category: 'allies' },
                { key: 'captives', label: 'Пленницы', count: anakim.captives, creatureId: 'human', category: 'separate', note: 'Не сражаются; на 8+ (2к6)' }
            ];
            out.population = lairPopulation(out.roles, { source: 'anakim-castle' });
            out.hoard = null;
            return out;
        }
        if (base === 'ghoul') {
            var ghouls = knownNumber(opts.populationNumber, 'Гули');
            if (ghouls === null) decision('ghouls', 'Численность гулей в логове', 20, 120);
            out.population = ghouls === null ? null : lairPopulation([{ key: 'ghouls', label: 'Гули', count: ghouls, creatureId: 'ghoul', category: 'rankAndFile' }], { source: 'ghoul-lair' });
            return out;
        }
        if (base === 'djinn') {
            var kind = opts.lairKind;
            if (kind === undefined) {
                var kindRoll = rng.d2d6('2к6 вида логова джинна');
                out.rolled.lairKindRoll = kindRoll;
                kind = kindRoll >= 4 && kindRoll <= 5 ? 'castle' : 'cave';
            }
            out.lairKind = kind;
            out.roles = [];
            if (kind === 'cave') {
                var djinnCount = opts.djinn !== undefined ? wholeCount(opts.djinn, 'Джинны') : rng.d3('к3 джиннов в пещере');
                out.rolled.djinn = djinnCount;
                out.roles.push({ key: 'djinns', label: 'Джинны', count: djinnCount, creatureId: 'djinn', category: 'rankAndFile' });
                out.population = lairPopulation(out.roles, { source: 'djinn-cave' });
                out.hoardCount = opts.hoards !== undefined ? wholeCount(opts.hoards, 'Клады джиннов') : (opts.treasure !== undefined ? null : rng.d3('к3 клада джинна'));
                out.rolled.hoards = out.hoardCount;
            } else {
                var ordinary = knownNumber(opts.ordinaryDjinn, 'Обычные джинны');
                if (ordinary === null) decision('ordinaryDjinn', 'Обычные джинны в замке', 1, 10);
                out.roles.push({ key: 'djinns', label: 'Обычные джинны', count: ordinary === null ? 0 : ordinary, creatureId: 'djinn', category: 'rankAndFile' });
                out.roles.push({ key: 'djinn-lord', label: 'Повелитель джиннов', count: 1, creatureId: 'djinn', category: 'leaders', note: '9 ранений, 4 атаки, ПН 40' });
                out.population = lairPopulation(out.roles, { source: 'djinn-castle' });
                var spellCount = opts.permanentSpells !== undefined ? wholeCount(opts.permanentSpells, 'Постоянные Чары') : rng.d6('к6 постоянных Чар замка джинна');
                out.rolled.permanentSpells = spellCount;
                out.spells = [];
                for (var ds = 0; ds < spellCount; ds++) {
                    var face = rng.d6('к6 вида постоянных Чар джинна');
                    var spellId = face <= 4 ? 'special-wind' : 'special-inspiration';
                    out.spells.push({ roll: face, id: spellId, name: FORMULA_BY_ID[spellId].name });
                }
                out.hoardCount = ordinary === null ? null : ordinary + 1;
            }
            return out;
        }
        if (base === 'ifrit') {
            var ifrit = bestiaryIfrit({ trapped: opts.trapped, trapMultiplier: opts.trapMultiplier, withLair: true }, rng);
            out.rolled.trapped = ifrit.trapped;
            out.rolled.multiplier = ifrit.multiplier;
            out.rolled.permanentSpells = ifrit.permanentSpells ? ifrit.permanentSpells.count : null;
            out.roles = [{
                key: 'ifrit', label: 'Ифрит', count: 1, creatureId: 'ifrit', category: 'leaders',
                wounds: ifrit.wounds, pn: ifrit.pn, trapped: ifrit.trapped, multiplier: ifrit.multiplier
            }];
            out.population = lairPopulation(out.roles, { source: 'ifrit-cave' });
            out.ifrit = ifrit;
            return out;
        }
        if (base === 'naga') {
            var palaceNaga = opts.naga !== undefined ? wholeCount(opts.naga, 'Наги') : rng.d6('к6 наг во дворце');
            out.rolled.naga = palaceNaga;
            out.roles = [{ key: 'nagas', label: 'Наги', count: palaceNaga, creatureId: 'naga', category: 'rankAndFile', gem: nagaGem(5) }];
            out.population = lairPopulation(out.roles, { source: 'naga-palace' });
            out.gems = [];
            for (var ng = 0; ng < palaceNaga; ng++) out.gems.push(nagaGem(5));
            out.hoardCount = palaceNaga;
            return out;
        }
        if (base === 'rakshasa') {
            var baseCount = opts.baseRakshasa !== undefined ? wholeCount(opts.baseRakshasa, 'Ракшасы') : rng.d6('к6 ракшасов');
            out.rolled.baseRakshasa = baseCount;
            var total = baseCount * 3;
            out.roles = [
                { key: 'rakshasas', label: 'Ракшасы', count: total - 1, creatureId: 'rakshasa', category: 'rankAndFile' },
                { key: 'rakshasa-large', label: 'Крупный ракшас', count: 1, creatureId: 'rakshasa', category: 'leaders', wounds: 6, note: 'Вдвое крупнее обычного' }
            ];
            out.population = lairPopulation(out.roles, { source: 'rakshasa-lair' });
            out.hoardCount = 1;
            return out;
        }
        if (base === 'centaur') {
            var men = opts.men !== undefined ? wholeCount(opts.men, 'Мужчины') : rng.d6('к6 мужчин-кентавров');
            var women = opts.women !== undefined ? wholeCount(opts.women, 'Женщины') : rng.d2d6('2к6 женщин-кентавров');
            var children = opts.children !== undefined ? wholeCount(opts.children, 'Дети') : rng.d6('к6 детей-кентавров');
            out.rolled.men = men; out.rolled.women = women; out.rolled.children = children;
            var groveCheck = opts.groveCheck !== undefined ? opts.groveCheck : rng.d2d6('2к6 рощи гамадриад');
            var satyrCheck = opts.satyrCheck !== undefined ? opts.satyrCheck : rng.d2d6('2к6 сатиров в стойбище');
            var nymphCheck = opts.nymphCheck !== undefined ? opts.nymphCheck : rng.d2d6('2к6 нимф поблизости');
            out.rolled.groveCheck = groveCheck;
            out.rolled.satyrCheck = satyrCheck;
            out.rolled.nymphCheck = nymphCheck;
            var satyrs = satyrCheck >= 2 && satyrCheck <= 7 ? rng.d6('к6 сатиров при стойбище') : 0;
            out.rolled.satyrs = satyrs;
            out.roles = [
                { key: 'men', label: 'Кентавры-мужчины', count: men, creatureId: 'centaur', category: 'rankAndFile' },
                { key: 'women', label: 'Кентавры-женщины', count: women, creatureId: 'centaur', category: 'rankAndFile', wounds: 4 },
                { key: 'children', label: 'Дети-кентавры', count: children, creatureId: 'centaur', category: 'separate', note: '2–5 ранений по возрасту' }
            ];
            if (satyrs) out.roles.push({ key: 'satyrs', label: 'Сатиры', count: satyrs, creatureId: 'satyr', category: 'allies', includedInTotal: false });
            out.features = {
                grove: groveCheck >= 8,
                satyrs: satyrs,
                nymphs: nymphCheck >= 4 && nymphCheck <= 5 ? 'поблизости' : 'нет'
            };
            out.population = lairPopulation(out.roles, { source: 'centaur-settlement' });
            return out;
        }
        if (base === 'dryad') {
            var dryads = opts.dryads !== undefined ? wholeCount(opts.dryads, 'Дриады') : rng.d6('к6 дриад');
            out.rolled.dryads = dryads;
            out.roles = [{ key: 'dryads', label: 'Дриады', count: dryads, creatureId: 'dryad', category: 'rankAndFile' }];
            out.companions = [];
            for (var d = 0; d < dryads; d++) {
                var warriorRoll = rng.d2d6('2к6 воина при дриаде');
                var satyrRoll = rng.d2d6('2к6 сатиров при дриаде');
                var companion = { dryad: d + 1, warriorRoll: warriorRoll, satyrRoll: satyrRoll, warrior: warriorRoll >= 4 && warriorRoll <= 5, satyrs: satyrRoll >= 2 && satyrRoll <= 7 ? rng.d6('к6 сатиров при дриаде') : 0 };
                out.companions.push(companion);
                if (companion.warrior) out.roles.push({ key: 'warrior-' + (d + 1), label: 'Человеческий воин при дриаде ' + (d + 1), count: 1, creatureId: 'human', category: 'separate' });
                if (companion.satyrs) out.roles.push({ key: 'satyrs-' + (d + 1), label: 'Сатиры при дриаде ' + (d + 1), count: companion.satyrs, creatureId: 'satyr', category: 'allies' });
            }
            out.population = lairPopulation(out.roles, { source: 'dryad-grove' });
            return out;
        }
        if (base === 'hamadryad') {
            var oaks = opts.oaks !== undefined ? wholeCount(opts.oaks, 'Дубы') : rng.d6('к6 дубов гамадриад');
            out.rolled.oaks = oaks;
            out.roles = [{ key: 'hamadryads', label: 'Гамадриады', count: oaks, creatureId: 'hamadryad', category: 'rankAndFile', note: 'По одной на дуб' }];
            out.population = lairPopulation(out.roles, { source: 'hamadryad-grove' });
            return out;
        }
        if (base === 'nymph') {
            var nereid = articleId === 'nymph-nereid';
            var nymphs = opts.nymphs !== undefined ? wholeCount(opts.nymphs, 'Нимфы') : rng.d3('к3 нимф');
            out.rolled.nymphs = nymphs;
            out.roles = [{ key: 'nymphs', label: 'Нимфы', count: nymphs, creatureId: articleId, category: 'rankAndFile' }];
            out.companions = [];
            for (var n = 0; n < nymphs; n++) {
                var nWarrior = rng.d2d6('2к6 воина при нимфе');
                var nSatyr = nereid ? null : rng.d2d6('2к6 сатиров при нимфе');
                var nc = { nymph: n + 1, warriorRoll: nWarrior, satyrRoll: nSatyr, warrior: nWarrior >= 11, satyrs: nSatyr !== null && nSatyr >= 8 ? rng.d6('к6 сатиров при нимфе') : 0 };
                out.companions.push(nc);
                if (nc.warrior) out.roles.push({ key: 'warrior-' + (n + 1), label: 'Человеческий воин при нимфе ' + (n + 1), count: 1, creatureId: 'human', category: 'separate' });
                if (nc.satyrs) out.roles.push({ key: 'satyrs-' + (n + 1), label: 'Сатиры при нимфе ' + (n + 1), count: nc.satyrs, creatureId: 'satyr', category: 'allies' });
            }
            out.population = lairPopulation(out.roles, { source: nereid ? 'nereid-palace' : 'nymph-domain' });
            return out;
        }
        if (base === 'griffin') {
            var griffin = opts.griffin || bestiaryGriffin({ terrain: opts.terrain || 'mountains', nest: opts.nest === undefined ? true : Boolean(opts.nest), number: opts.number, withTreasure: false }, rng);
            if (!griffin.number) throw new Error('Грифон без числа особей');
            out.rolled.griffins = griffin.number;
            out.roles = [{ key: 'griffins', label: 'Грифоны', count: griffin.number, creatureId: 'griffin', category: 'rankAndFile' }];
            out.population = lairPopulation(out.roles, { source: 'griffin-nest' });
            out.griffin = griffin;
            return out;
        }
        if (base === 'roc') {
            var roc = opts.roc || rocEncounter({
                terrain: opts.terrain || 'mountains',
                sex: opts.sex,
                eggs: opts.eggs,
                newborns: opts.newborns,
                fledged: opts.fledged,
                grown: opts.grown
            }, rng);
            out.roc = roc;
            out.roles = [];
            roc.adults.forEach(function (adult, index) {
                out.roles.push({ key: 'roc-adult-' + (index + 1), label: 'Взрослый рух (' + (adult.sex === 'male' ? 'самец' : 'самка') + ')', count: 1, creatureId: adult.sex === 'male' ? 'roc-male' : 'roc-female', category: 'leaders', wounds: adult.wounds });
            });
            (roc.eggs || []).forEach(function (egg, index) {
                out.roles.push({ key: 'roc-egg-' + (index + 1), label: 'Яйцо руха', count: 1, creatureId: 'roc', category: 'separate', includedInTotal:false, note: 'Не боец; кладка' });
            });
            roc.chicks.forEach(function (chick, index) {
                out.roles.push({ key: 'roc-chick-' + (index + 1), label: 'Птенец руха (' + ({newborn:'новорождённый',fledged:'оперившийся',grown:'подросший'})[chick.stage] + ')', count: 1, creatureId: 'roc', category: 'separate', wounds: chick.wounds, note: chick.note });
            });
            out.population = lairPopulation(out.roles, { source: 'roc-nest' });
            return out;
        }
        if (base === 'lycanthrope') {
            var werewolves = knownNumber(opts.populationNumber, 'Ликантропы');
            if (werewolves === null) decision('lycanthropes', 'Численность ликантропов в логове', 1, 20);
            out.population = werewolves === null ? null : lairPopulation([{ key: 'lycanthropes', label: 'Ликантропы', count: werewolves, creatureId: articleId, category: 'rankAndFile' }], { source: 'lycanthrope-lair' });
            return out;
        }
        if (base === 'ogre') {
            var ogres = knownNumber(opts.populationNumber, 'Огры');
            var females = knownNumber(opts.females, 'Самки огров');
            if (ogres !== null) out.rolled.ogres = ogres;
            if (females !== null) out.rolled.ogreFemales = females;
            if (ogres === null) decision('ogres', 'Численность огров в логове', OGRE_POPULATIONS.lair.min, OGRE_POPULATIONS.lair.max);
            if (females === null) decision('ogreFemales', 'Самки огров', 1, 10);
            out.population = ogres === null ? null : lairPopulation([
                { key: 'ogres', label: 'Огры', count: ogres, creatureId: 'ogre', category: 'rankAndFile' },
                { key: 'ogresses', label: 'Самки огров', count: females === null ? 0 : females, creatureId: 'ogre', category: 'rankAndFile', note: 'На пятую часть мельче, боевые показатели те же' }
            ], { source: 'ogre-lair' });
            return out;
        }
        if (base === 'tengu') {
            var warriors = knownNumber(opts.populationNumber, 'Воины тэнгу');
            if (warriors === null) decision('tenguWarriors', 'Воины в городе тэнгу', TENGU_POPULATIONS.city.min, TENGU_POPULATIONS.city.max);
            out.population = warriors === null ? null : lairPopulation([{ key: 'tengu', label: 'Воины тэнгу', count: warriors, creatureId: 'tengu', category: 'rankAndFile' }], { source: 'tengu-city' });
            return out;
        }
        if (base === 'cyclops') {
            var sheep = knownNumber(opts.sheep, 'Овцы');
            if (sheep === null) decision('sheep', 'Овцы в стаде циклопа', 10, 100);
            out.population = lairPopulation([
                { key: 'cyclops', label: 'Циклоп', count: 1, creatureId: 'cyclops', category: 'leaders' },
                { key: 'sheep', label: 'Овцы', count: sheep === null ? 0 : sheep, creatureId: 'goat-sheep', category: 'separate', note: 'Стадо; каждая овца стоит 3 серебряных' }
            ], { source: 'cyclops-cave' });
            return out;
        }
        if (base === 'sphinx' && articleId === 'sphinx-beast') {
            var beasts = opts.beasts !== undefined ? wholeCount(opts.beasts, 'Сфинксы') : rng.d6('к6 сфинксов со звериной головой');
            out.rolled.beasts = beasts;
            out.population = lairPopulation([{ key: 'sphinxes', label: 'Сфинксы со звериной головой', count: beasts, creatureId: 'sphinx-beast', category: 'rankAndFile' }], { source: 'sphinx-lair' });
            return out;
        }
        if (base === 'trau') {
            var trauCount = opts.count !== undefined ? wholeCount(opts.count, 'Трау') : (opts.trollLair ? 2 : null);
            if (trauCount === null) decision('trau', 'Трау в логове', 1, 3);
            out.population = trauCount === null ? null : lairPopulation([{ key: 'trau', label: 'Трау', count: trauCount, creatureId: 'trau', category: 'rankAndFile' }], { source: 'trau-cave' });
            return out;
        }
        if (base === 'dragon') {
            var dragon = null;
            if (opts.dragon) dragon = opts.dragon;
            else if (opts.ageStep !== undefined || opts.size !== undefined || opts.sex !== undefined) {
                dragon = createDragonForEncounter(articleId === 'dragon-great' ? 'dragon-great' : 'dragon', opts, rng);
                out.rolled.dragon = dragon;
            } else {
                decision('ageStep', 'Возрастная ступень вирма', 1, 40, 'Книга велит выбирать ступень в диапазоне, а не бросать');
            }
            out.roles = [{ key: 'dragon', label: 'Вирм', count: 1, creatureId: articleId, category: 'leaders', dragon: dragon }];
            out.population = lairPopulation(out.roles, { source: 'dragon-lair' });
            out.dragon = dragon;
            return out;
        }
        if (base === 'vampire' || base === 'minotaur' || base === 'hydra' || base === 'sphinx') {
            var single = lairSinglePopulation(articleId, opts);
            if (base === 'hydra') single.population.roles[0].heads = 9;
            return single;
        }
        if (base === 'elf' || base === 'fairy') {
            return lairFaePopulation(articleId, opts, rng);
        }
        return {
            status: 'needs-decision',
            reason: 'referee-lair',
            decisions: [{ id: 'population', label: 'Население логова', kind: 'count', min: 1, max: null, note: 'Книга не задаёт численность; Рефери' }],
            issues: [],
            unresolved: [],
            source: 'Приложение I'
        };
    }

    function lairPopulationFor(articleId, opts, rng) {
        opts = opts || {};
        if (opts.encounter && (opts.encounter.parts || opts.encounter.roles || opts.encounter.population || lairHasLedger(opts.encounter))) {
            return {
                status: 'ready',
                population: lairPopulation(opts.encounter, { source: 'encounter', rng: false, generated: false }),
                generated: false,
                decisions: [],
                issues: [],
                encounter: lairClone(opts.encounter),
                note: 'Население взято из уже сгенерированной встречи; повторно не бросается'
            };
        }
        if (opts.party) return lairPartyPopulation(opts.party, { source: 'known-party' });
        if (opts.population !== undefined && opts.population !== null) {
            return {
                status: 'ready',
                population: lairPopulation(opts.population, { source: 'known-population', rng: false }),
                generated: false,
                decisions: [],
                issues: []
            };
        }
        var cls = lairClass(articleId);
        if (cls.population.indexOf('fae:') === 0) return lairFaePopulation(articleId, opts, rng);
        if (cls.population.indexOf('special:') === 0) {
            var special = lairSpecialPopulation(articleId, opts, rng);
            if (special.decisions && special.decisions.length) special.status = 'needs-decision';
            return special;
        }
        if (cls.population === 'single') return lairSinglePopulation(articleId, opts);
        return {
            status: 'needs-decision',
            reason: 'referee-lair',
            decisions: [{ id: 'population', label: 'Население логова', kind: 'count', min: 1, max: null, note: 'Книга не задаёт численность; Рефери' }],
            issues: [],
            unresolved: [],
            source: 'Приложение I'
        };
    }

    // ---------- entrances and structure ----------

    function lairPlanEntrances(articleId, opts, rng) {
        opts = opts || {};
        var cls = lairClass(articleId);
        if (cls.types.indexOf('cave-complex') < 0 && cls.structure !== 'cave-complex') return null;
        var main = {
            id: 'main',
            kind: 'main',
            label: 'Главный вход',
            width: { status: 'referee', min: 4, max: 9, note: 'Ширина 4–9 м; конкретное значение выбирает Рефери' },
            height: { status: 'referee', min: 4, max: 9, note: 'Высота 4–9 м; конкретное значение выбирает Рефери' }
        };
        var sides = [];
        var sideSpecs = opts.sideEntrances;
        var count = null;
        if (sideSpecs === undefined) count = rng.d3('к3 боковых входов');
        else if (typeof sideSpecs === 'number') count = wholeCount(sideSpecs, 'Боковые входы');
        else if (Array.isArray(sideSpecs)) count = sideSpecs.length;
        else throw new Error('sideEntrances: нужен массив или число');
        for (var i = 0; i < count; i++) {
            var supplied = Array.isArray(sideSpecs) ? sideSpecs[i] : null;
            var type;
            var roll = null;
            if (supplied && (supplied.type === 'fissure' || supplied.type === 'constructed')) type = supplied.type;
            else if (supplied === 'fissure' || supplied === 'constructed') type = supplied;
            else {
                roll = rng.d2d6('2к6 вида бокового входа ' + (i + 1));
                type = roll >= 4 && roll <= 5 ? 'fissure' : 'constructed';
            }
            sides.push({
                id: 'side-' + (i + 1),
                kind: 'side',
                label: 'Боковой вход ' + (i + 1),
                type: type,
                typeLabel: type === 'fissure' ? 'Естественная расселина' : 'Проложенный ход',
                roll: roll,
                width: type === 'fissure' ? { status: 'referee', note: 'Размеры расселины определяет Рефери' } : { width: { status: 'referee', min: 4, max: 9 }, height: { status: 'referee', min: 4, max: 9 } }
            });
        }
        return { main: main, sides: sides, count: count };
    }

    function lairPlanGuardRunes(articleId, entrances, opts, rng) {
        var cls = lairClass(articleId);
        if (!entrances || (cls.defenses !== 'dwarf' && cls.defenses !== 'troll')) return [];
        var people = cls.defenses;
        var planned = [];
        function makeRune(runeId, entranceId, placement, sequence) {
            var rune = FAE_BY_ID[runeId];
            if (!rune) throw new Error('Неизвестная выбранная Руна: ' + runeId);
            var entry = {
                id: rune.id, rune: rune.id, name: rune.name, cost: rune.cost, prep: rune.prep, save: rune.save,
                entranceId: entranceId, placement: placement, sequence: sequence, selected: true,
                source: 'Выбор Рефери вместо броска'
            };
            planned.push(entry);
            return entry;
        }
        function rollRune(entranceId, placement, sequence) {
            var total = rng.d2d6('2к6 охранной Руны (' + placement + ')');
            var branch = null;
            if (total === 7 && people === 'dwarf') branch = rng.d6('к6 ветви Руны при сумме 7');
            var rune = lairGuardTable(people, total, branch);
            rune.entranceId = entranceId;
            rune.placement = placement;
            rune.sequence = sequence;
            planned.push(rune);
            return rune;
        }
        if (Array.isArray(opts.mainRunes)) {
            opts.mainRunes.forEach(function (id, index) { makeRune(id, 'main', 'main', index + 1); });
        } else {
            var mainCount = opts.mainRunes !== undefined ? wholeCount(opts.mainRunes, 'Охранные Руны главного входа') : rng.d3('к3 охранных Рун главного входа');
            for (var m = 0; m < mainCount; m++) rollRune('main', 'main', m + 1);
        }
        (entrances.sides || []).forEach(function (side) {
            if (side.type === 'fissure') {
                planned.push({
                    id: 'rune-traps', rune: 'rune-traps', name: FAE_BY_ID['rune-traps'].name, cost: FAE_BY_ID['rune-traps'].cost,
                    prep: FAE_BY_ID['rune-traps'].prep, entranceId: side.id, placement: 'fissure', sequence: 1,
                    fixed: true, source: 'Пещерные комплексы фэйри. Расселина защищена Руной Ловушек'
                });
            } else {
                var selected = opts.sideRunes && opts.sideRunes[side.id];
                if (selected) makeRune(selected, side.id, 'side', 1);
                else rollRune(side.id, 'side', 1);
            }
        });
        return planned;
    }

    function lairGenericStructure(cls, state) {
        var type = (state && state.lairType) || (cls.types && cls.types[0]) || 'lair';
        var structure = {
            kind: cls.structure || 'generic',
            type: lairType(type),
            elements: [],
            notes: [cls.note || 'Структура определяется статьёй и Рефери'],
            levels: null,
            entrances: null,
            source: 'Приложение I'
        };
        var info = (state && state.popInfo) || {};
        if (info.roc) structure.roc = info.roc;
        if (info.griffin) structure.griffin = info.griffin;
        if (info.companions) structure.companions = info.companions;
        if (info.features) structure.features = info.features;
        if (state && state.popInfo && state.popInfo.ifrit) structure.ifrit = state.popInfo.ifrit;
        if (state && state.popInfo && state.popInfo.lairKind) structure.lairKind = state.popInfo.lairKind;
        return structure;
    }

    function lairBuildStructure(articleId, state, decisions, rng) {
        var cls = lairClass(articleId);
        var base = lairBaseId(articleId);
        if (base === 'goblin') {
            if (state.lairType !== 'cave-complex') {
                var goblinGeneric = lairGenericStructure(cls, state);
                goblinGeneric.type = lairType(state.lairType || 'cave');
                goblinGeneric.notes = ['Гоблинское логово вне гор и подземелья: открытый лагерь или пещера; тоннели, помещения и тронный зал пещерного комплекса не применяются.'];
                goblinGeneric.guards = [];
                goblinGeneric.guardNote = 'Стража пещерного комплекса не применяется; состав лагеря определяет Рефери.';
                return goblinGeneric;
            }
            return lairGoblinStructure(state, decisions);
        }
        if (base === 'dwarf') return lairDwarfStructure(state, decisions, rng);
        if (base === 'troll') return lairTrollStructure(state, decisions, rng);
        if (base === 'dark-elf') return lairDarkElfStructure(state);
        var generic = lairGenericStructure(cls, state);
        if (cls.structure === 'dragon') {
            var dragon = state.popInfo && state.popInfo.dragon;
            generic.dragonLair = rollDragonLair({ winged: Boolean(dragon && dragon.features && dragon.features.wings) }, rng);
            generic.type = lairType(generic.dragonLair.kind === 'ruins' ? 'ruins' : (generic.dragonLair.kind === 'volcano' ? 'volcano' : (generic.dragonLair.kind === 'mountain-nest' ? 'nest' : 'cave')));
        }
        return generic;
    }

    function lairGoblinStructure(state, decisions) {
        var pop = state.population;
        var goblins = pop.roles.filter(function (r) { return r.creatureId === 'goblin' && r.key !== 'king' && r.key !== 'goblins'; }).reduce(function (s, r) { return s + r.count; }, 0);
        if (!goblins) goblins = (pop.byRole['unarmored'] || 0) + (pop.byRole['armored'] || 0);
        var tunnels = Math.round(goblins * 0.6 * 10) / 10;
        var chambers = Math.floor(goblins / 30);
        var posts = [];
        var mainGuard = decisions && decisions.mainGuard !== undefined ? wholeCount(decisions.mainGuard, 'Стража главного входа') : null;
        if (mainGuard !== null) {
            posts.push({ id: 'goblin-main-guard', label: 'Стража главного входа', roleKey: 'unarmored', count: mainGuard - Math.min(Math.floor(mainGuard / 10), pop.byRole['armored'] || 0) });
            posts.push({ id: 'goblin-main-armored', label: 'Стража главного входа в доспехах', roleKey: 'armored', count: Math.min(Math.floor(mainGuard / 10), pop.byRole['armored'] || 0) });
        }
        var alloc = lairAllocate(pop, posts);
        (state.entrances.sides || []).forEach(function (side) {
            if (side.type !== 'constructed') return;
            var value = decisions && decisions['sideGuard:' + side.id] !== undefined ? wholeCount(decisions['sideGuard:' + side.id], 'Стража бокового входа') : null;
            if (value === null) return;
            var one = lairAllocate(alloc.population, [{ id: side.id + '-guard', label: 'Стража ' + side.label, roleKey: 'unarmored', count: value }]);
            alloc.population = one.population;
        });
        state.population = alloc.population;
        var elements = [];
        elements.push({ id: 'throne-room', kind: 'throne-room', label: 'Тронный зал', separate: true, wallLength: { status: 'referee' } });
        for (var i = 0; i < chambers; i++) {
            elements.push({ id: 'chamber-' + (i + 1), kind: 'chamber', label: 'Помещение ' + (i + 1), wallLength: { status: 'referee' } });
        }
        return {
            kind: 'goblin-cave-complex',
            type: lairType('cave-complex'),
            populationBasis: goblins,
            tunnelLengthM: tunnels,
            tunnelRule: '0,6 м тоннелей на каждого гоблина',
            chambers: chambers,
            elements: elements,
            throneRoom: { separate: true, label: 'Центральный тронный зал', dimensions: { status: 'referee' } },
            wallLimitM: tunnels,
            wallCheck: { status: 'referee', note: 'Сумма наибольших стен всех помещений не может превышать длину тоннелей' },
            levels: null,
            levelNote: 'Число уровней гоблинского комплекса книгой не задано',
            entrances: state.entrances,
            guards: lairGuardAssignments(alloc.population),
            guardShortages: alloc.shortages,
            source: 'Пещерные комплексы фэйри. Комплекс гоблинов'
        };
    }

    function lairDwarfStructure(state, decisions, rng) {
        var pop = state.population;
        var dwarfRoles = pop.roles.filter(function (r) { return r.creatureId === 'dwarf'; });
        var dwarfs = dwarfRoles.reduce(function (s, r) { return s + r.count; }, 0);
        var levels = Math.ceil(dwarfs / 100);
        var perLevel = decisions && decisions.chambersPerLevel !== undefined ? wholeCount(decisions.chambersPerLevel, 'Помещения на уровне') : null;
        if (levels > 0 && perLevel === null) perLevel = null;
        var posts = [];
        posts.push({ id: 'dwarf-main-masters', label: 'Мастера рун главного входа', roleKey: 'rune-masters', count: 6 });
        posts.push({ id: 'dwarf-main-guard', label: 'Дварфы главного входа', roleKey: 'dwarves', count: 30 });
        posts.push({ id: 'dwarf-throne-masters', label: 'Мастера рун тронного зала', roleKey: 'rune-masters', count: 12 });
        posts.push({ id: 'dwarf-throne-guard', label: 'Дварфы тронного зала', roleKey: 'dwarves', count: 60 });
        (state.entrances.sides || []).forEach(function (side, index) {
            if (side.type !== 'constructed') return;
            var detail = (state.guardDetails || [])[index];
            if (detail) {
                var masters = detail.magi.filter(function (m) { return m.caste === 'dwarf-rune-master'; }).reduce(function (s, m) { return s + m.count; }, 0);
                posts.push({ id: side.id + '-masters', label: 'Мастера рун ' + side.label, roleKey: 'rune-masters', count: masters });
                posts.push({ id: side.id + '-guard', label: 'Стража ' + side.label, roleKey: 'dwarves', count: detail.rankAndFile });
            } else {
                var value = decisions && decisions['sideGuardMasters:' + side.id] !== undefined ? wholeCount(decisions['sideGuardMasters:' + side.id], 'Мастера рун бокового входа') : null;
                if (value !== null) {
                    posts.push({ id: side.id + '-masters', label: 'Мастера рун ' + side.label, roleKey: 'rune-masters', count: value });
                    posts.push({ id: side.id + '-guard', label: 'Стража ' + side.label, roleKey: 'dwarves', count: value * 5 });
                }
            }
        });
        var alloc = lairAllocate(pop, posts);
        state.population = alloc.population;
        var levelList = [];
        for (var l = 1; l <= levels; l++) {
            levelList.push({
                index: l,
                role: l === 1 ? 'upper' : 'lower',
                chambers: perLevel,
                chamberCapacity: [1, 10],
                throneRoom: l === 1,
                mainPassages: l === 1,
                dwellings: l > 1,
                mines: l > 1
            });
        }
        return {
            kind: 'dwarf-cave-complex',
            type: lairType('cave-complex'),
            populationBasis: dwarfs,
            levels: levelList,
            levelCount: levels,
            chambersPerLevel: perLevel,
            chambersKnown: perLevel !== null,
            chamberCapacity: [1, 10],
            throneRoom: {
                level: 1,
                dimensions: { minWidthM: 30, minLengthM: 60, status: 'referee', note: 'Не менее 30 × 60 м' },
                guards: lairGuardAssignments(alloc.population).filter(function (a) { return a.postId.indexOf('throne') >= 0; }),
                guardRule: '12 мастеров рун и 60 дварфов либо меньший отряд при ограниченном населении'
            },
            entrances: state.entrances,
            guards: lairGuardAssignments(alloc.population),
            guardShortages: alloc.shortages,
            sideEntranceLevels: (state.entrances.sides || []).map(function (side) {
                return { sideId: side.id, level: levels === 1 ? 1 : { status: 'referee', note: 'Точное распределение уровней книгой не задано' } };
            }),
            source: 'Пещерные комплексы фэйри. Комплекс дварфов'
        };
    }

    function lairTrollStructure(state, decisions, rng) {
        var pop = state.population;
        var trolls = pop.roles.filter(function (r) { return r.creatureId === 'troll' || r.creatureId === 'troll-lord' || r.creatureId === 'troll-king'; }).reduce(function (s, r) { return s + r.count; }, 0);
        var levels = Math.ceil(trolls / 300);
        var posts = [];
        var mainLords = state.rolled.mainLords !== undefined ? state.rolled.mainLords : 0;
        posts.push({ id: 'troll-main-lords', label: 'Владыки главного входа', roleKey: 'troll-lords', count: mainLords });
        var mainTrolls = decisions && decisions.mainTrolls !== undefined ? wholeCount(decisions.mainTrolls, 'Тролли главного входа') : null;
        if (mainTrolls !== null) posts.push({ id: 'troll-main-guard', label: 'Тролли главного входа', roleKey: 'trolls', count: mainTrolls });
        (state.entrances.sides || []).forEach(function (side, index) {
            if (side.type !== 'constructed') return;
            var branch = state.sideBranches && state.sideBranches[index];
            if (!branch) return;
            if (branch.branch <= 4) {
                posts.push({ id: side.id + '-lord', label: 'Владыка ' + side.label, roleKey: 'troll-lords', count: 1 });
                posts.push({ id: side.id + '-guard', label: 'Тролли ' + side.label, roleKey: 'trolls', count: branch.trolls });
            } else {
                posts.push({ id: side.id + '-ogres', label: 'Огры ' + side.label, roleKey: 'ogres', count: 2 });
            }
        });
        posts.push({ id: 'troll-hoard-guard', label: 'Стража общего клада', roleKey: pop.byRole['troll-king'] ? 'troll-king' : 'troll-lords', count: 1 });
        var alloc = lairAllocate(pop, posts);
        state.population = alloc.population;
        var communal = [{
            id: 'main-communal-cave',
            label: 'Общая пещера у главного входа',
            level: 1,
            capacity: 100,
            occupants: null,
            note: 'Вмещает до 100 троллей; при обнаружении в ней находится 1–100 троллей в пределах действительного населения'
        }];
        return {
            kind: 'troll-cave-complex',
            type: lairType('cave-complex'),
            populationBasis: trolls,
            levels: levels,
            levelCount: levels,
            communalCaves: communal,
            communalCapacity: 100,
            additionalCommunalCaves: { status: 'referee', note: 'Число общих пещер сверх главной книгой не задано' },
            upperLevel: 'Общие пещеры',
            deeperLevels: 'Покои владык, короля и кладовые',
            throneRoom: null,
            entrances: state.entrances,
            guards: lairGuardAssignments(alloc.population),
            guardShortages: alloc.shortages,
            hoardGuard: lairGuardAssignments(alloc.population).filter(function (a) { return a.postId === 'troll-hoard-guard'; })[0] || null,
            sideEntranceLevels: (state.entrances.sides || []).map(function (side) {
                return { sideId: side.id, level: levels === 1 ? 1 : { status: 'referee', note: 'Случайное распределение уровней книгой не задано' } };
            }),
            source: 'Пещерные комплексы фэйри. Комплекс троллей'
        };
    }

    function lairDarkElfStructure(state) {
        var pop = state.population;
        var total = pop.total;
        var tunnels = Math.round(total * 0.6 * 10) / 10;
        var chambers = Math.floor(total / 30);
        var elements = [{ id: 'central-hall', kind: 'central-hall', label: 'Центральный зал', separate: true, note: 'Без короля и тронного зала свартальвов' }];
        for (var i = 0; i < chambers; i++) elements.push({ id: 'chamber-' + (i + 1), kind: 'chamber', label: 'Помещение ' + (i + 1), wallLength: { status: 'referee' } });
        return {
            kind: 'dark-elf-cave-complex',
            type: lairType('cave-complex'),
            populationBasis: total,
            tunnelLengthM: tunnels,
            tunnelRule: 'Архитектура по образцу гоблинского комплекса; 0,6 м тоннелей на каждого свартальва',
            chambers: chambers,
            elements: elements,
            throneRoom: null,
            centralHall: { label: 'Центральный зал', note: 'Не тронный зал: у свартальвов нет короля' },
            wallLimitM: tunnels,
            wallCheck: { status: 'referee', note: 'Сумма наибольших стен помещений не может превышать длину тоннелей' },
            levels: null,
            entrances: state.entrances,
            guards: [],
            guardNote: 'Свартальвы не владеют магией; охранные Руны и особые стражи статьёй не заданы',
            magicDefenses: { status: 'none', note: 'Свартальвы не владеют магией' },
            source: 'Приложение I. Чёрный эльф; Пещерные комплексы фэйри'
        };
    }

    function lairValidateChamberWalls(chambers, tunnelLengthM) {
        if (!Array.isArray(chambers)) throw new Error('Нужен список помещений');
        if (typeof tunnelLengthM !== 'number' || tunnelLengthM < 0) throw new Error('Нужна длина тоннелей');
        var sum = 0;
        var missing = [];
        chambers.forEach(function (chamber, index) {
            var value = typeof chamber === 'number' ? chamber : chamber.longestWallM;
            if (typeof value !== 'number' || value < 0) {
                missing.push(index);
                return;
            }
            sum += value;
        });
        return {
            tunnelLengthM: tunnelLengthM,
            wallSumM: missing.length ? null : sum,
            limitM: tunnelLengthM,
            ok: missing.length ? null : sum <= tunnelLengthM,
            missing: missing,
            note: 'Размеры помещений не входят в длину тоннелей; сумма наибольших стен не может её превышать'
        };
    }

    // ---------- lair entity ----------

    function lairDecision(id, label, min, max, note) {
        return { id: id, label: label, kind: 'count', min: min, max: max, note: note || null, required: true };
    }

    function lairDecisionValue(opts, id) {
        if (opts.decisions && opts.decisions[id] !== undefined) return opts.decisions[id];
        if (opts[id] !== undefined) return opts[id];
        return undefined;
    }

    function lairMergeDecisions(state, decisions) {
        var values = Object.assign(Object.create(null), state.values || {});
        if (decisions && typeof decisions === 'object' && !Array.isArray(decisions)) {
            Object.keys(decisions).forEach(function (key) {
                values[key] = decisions[key];
            });
        }
        return values;
    }

    function lairValidateDecisions(state, values, submitted) {
        var missing = [];
        var errors = [];
        var allowed = Object.create(null);
        var specs = (state.decisions || []).slice();
        specs.forEach(function (spec) { allowed[spec.id] = true; });
        // Existing optional treasure inputs remain valid only in their own context.
        // This validates input; it does not resume a completed treasury (II7-009).
        var treasureKind = lairClass(state.articleId).treasure;
        var optional = [];
        if (treasureKind === 'elf-castle' || treasureKind === 'fairy-castle') {
            optional.push(lairDecision('treasuryRolls', 'Броски казны', 0, null));
        }
        if (['dryad', 'nymph', 'minotaur', 'sphinx'].indexOf(state.baseId) >= 0) {
            optional.push(lairDecision(state.baseId + 'TreasureRoll', 'Проверка сокровищ', 2, 12));
        }
        optional.forEach(function (spec) {
            allowed[spec.id] = true;
            if (values[spec.id] !== undefined) specs.push(spec);
        });
        if (treasureKind === 'troll') allowed.communalTreasure = true;
        if (treasureKind === 'troll' && values.communalTreasure !== undefined) {
            var communal = values.communalTreasure;
            if (!communal || typeof communal !== 'object' || Array.isArray(communal)) {
                errors.push({ code: 'invalid-decisions', id: 'communalTreasure', message: 'Общий клад должен содержать количества' });
            } else {
                var amounts = { gold: communal.gold !== undefined ? communal.gold : communal.coins && communal.coins.gold, gems: communal.gems, other: communal.other !== undefined ? communal.other : communal.things };
                Object.keys(amounts).forEach(function (key) {
                    if (amounts[key] !== undefined && (!isWholeNumber(amounts[key]) || amounts[key] < 0)) {
                        errors.push({ code: 'decision-out-of-range', id: 'communalTreasure.' + key, message: 'Количество в общем кладе должно быть неотрицательным целым' });
                    }
                });
            }
        }
        if (submitted !== undefined && (!submitted || typeof submitted !== 'object' || Array.isArray(submitted))) {
            errors.push({ code: 'invalid-decisions', message: 'Решения должны быть объектом' });
        } else {
            Object.keys(submitted || {}).forEach(function (key) {
                if (!allowed[key]) errors.push({ code: 'unknown-decision', id: key, message: 'Неизвестное решение: ' + key });
            });
        }
        specs.forEach(function (spec) {
            if (values[spec.id] === undefined) {
                missing.push(spec);
                return;
            }
            var value = values[spec.id];
            if (!isWholeNumber(value) || value < spec.min || (spec.max !== null && value > spec.max)) {
                errors.push({ code: 'decision-out-of-range', id: spec.id, message: spec.label + ': нужно целое ' + spec.min + '–' + (spec.max === null ? '…' : spec.max), value: value });
            }
        });
        return { missing: missing, errors: errors };
    }

    function lairPending(state, missing, extra) {
        return Object.assign({
            status: 'needs-decision',
            articleId: state.articleId,
            name: state.name,
            missing: missing || [],
            decisions: state.decisions,
            rolled: state.rolled,
            population: state.population || null,
            note: 'Известные броски сохранены; продолжение не повторяет завершённые проверки'
        }, extra || {});
    }

    function lairStart(articleId, opts, rng) {
        opts = opts || {};
        var cls = lairClass(articleId);
        if (cls.support === 'none') {
            return { status: 'not-applicable', articleId: articleId, name: REGISTRY[articleId].name, note: 'Книга не задаёт логова', source: cls.note };
        }
        if (!rng) rng = createRollSource([]);
        var before = rng.log().length;
        var state = {
            version: VERSION,
            kind: 'lair',
            status: 'started',
            articleId: articleId,
            baseId: cls.baseId,
            name: REGISTRY[articleId].name,
            support: cls.support,
            typeIds: (cls.types || []).slice(),
            lairType: null,
            mode: opts.mode || 'prepare',
            source: REGISTRY[articleId].source,
            deferTreasure: !!opts.deferTreasure,
            startOptions: {
                terrain: opts.terrain || null,
                shore: opts.shore === undefined ? null : Boolean(opts.shore),
                largeLair: Boolean(opts.largeLair),
                lairKind: opts.lairKind || null
            },
            discovered: null,
            rolled: {},
            values: {},
            decisions: [],
            unresolved: [],
            issues: [],
            population: null,
            popInfo: null,
            guardDetails: null,
            entrances: null,
            runePlan: [],
            sideBranches: [],
            checks: {},
            structure: null,
            magic: null,
            treasure: null,
            generated: { population: false, structure: false, magic: false, treasure: false }
        };
        var initialValues = Object.create(null);
        function retainDecision(spec) {
            // A supplied value never removes its normative validation contract.
            state.decisions.push(spec);
            var value = lairDecisionValue(opts, spec.id);
            if (value !== undefined) initialValues[spec.id] = value;
        }
        var allowedTypes = cls.types || [];
        var preferredType = opts.lairType || (allowedTypes.indexOf('cave-complex') >= 0 ? 'cave-complex' : allowedTypes[0]);
        if (preferredType && allowedTypes.indexOf(preferredType) < 0) throw new Error('Тип логова ' + preferredType + ' не задан статьёй ' + articleId);
        state.lairType = preferredType || null;
        if (opts.mode === 'encounter' && !opts.encounter) {
            var discovery = lairDiscovery(articleId, opts, rng);
            state.discovered = discovery;
            if (discovery.status === 'outside' || discovery.status === 'not-found' || discovery.status === 'impossible' || discovery.status === 'not-applicable') {
                state.status = 'outside';
                state.note = discovery.note || 'Встреча не происходит в логове';
                return state;
            }
            if (discovery.status === 'needs-context' || discovery.status === 'needs-rng') {
                state.status = 'needs-decision';
                state.issues.push({ code: discovery.code || discovery.status, message: discovery.note || 'Нужен контекст' });
                return state;
            }
        } else {
            state.discovered = { status: opts.mode === 'visit' ? 'known' : 'prepared', rng: false, note: 'Логово готовится или уже известно' };
        }

        var popInfo = opts.encounterPopulation ? lairClone(opts.encounterPopulation) : lairPopulationFor(articleId, opts, rng);
        if (popInfo.lairKind) state.lairType = popInfo.lairKind;
        state.popInfo = {
            status: popInfo.status,
            source: popInfo.source || null,
            generated: Boolean(popInfo.generated),
            party: popInfo.population ? null : (popInfo.party || null),
            needsBuild: Boolean(popInfo.party && !popInfo.population),
            reason: popInfo.reason || null,
            lairKind: popInfo.lairKind || null,
            rolled: popInfo.rolled || null,
            spells: popInfo.spells || null,
            gems: popInfo.gems || null,
            hoardCount: popInfo.hoardCount === undefined ? null : popInfo.hoardCount,
            ifrit: popInfo.ifrit || null,
            roc: popInfo.roc || null,
            griffin: popInfo.griffin || null,
            companions: popInfo.companions || null,
            features: popInfo.features || null,
            dragon: popInfo.dragon || null
        };
        state.population = popInfo.population || null;
        state.generated.population = Boolean(popInfo.generated && popInfo.population);
        state.rolled = Object.assign(state.rolled, popInfo.rolled || {});
        (popInfo.decisions || []).forEach(retainDecision);
        (popInfo.issues || []).forEach(function (i) { state.issues.push(i); });
        (popInfo.unresolved || []).forEach(function (u) { state.unresolved.push(u); });
        if (popInfo.guardDetails) state.guardDetails = popInfo.guardDetails;
        if (popInfo.party && popInfo.party.guardDetails) state.guardDetails = popInfo.party.guardDetails;

        if (state.lairType === 'cave-complex') {
            state.entrances = lairPlanEntrances(articleId, opts, rng);
            state.runePlan = lairPlanGuardRunes(articleId, state.entrances, opts, rng);
            var base = lairBaseId(articleId);
            if (base === 'goblin') {
                retainDecision(lairDecision('mainGuard', 'Стража главного входа', 10, 100));
                (state.entrances.sides || []).forEach(function (side) {
                    if (side.type !== 'constructed') return;
                    var id = 'sideGuard:' + side.id;
                    retainDecision(lairDecision(id, 'Стража ' + side.label, 2, 20));
                });
            } else if (base === 'dwarf') {
                retainDecision(lairDecision('chambersPerLevel', 'Помещений на уровне', 21, 30));
                (state.entrances.sides || []).forEach(function (side, index) {
                    if (side.type !== 'constructed') return;
                    if (state.guardDetails && state.guardDetails[index]) return;
                    var id = 'sideGuardMasters:' + side.id;
                    retainDecision(lairDecision(id, 'Мастера рун ' + side.label, 1, 6, 'Отряд стражи: к6 мастеров, при каждом 5 дварфов'));
                });
            } else if (base === 'troll') {
                state.rolled.mainLords = opts.mainLords !== undefined ? wholeCount(opts.mainLords, 'Владыки главного входа') : rng.d6('к6 владык главного входа');
                retainDecision(lairDecision('mainTrolls', 'Тролли главного входа', 21, 30));
                (state.entrances.sides || []).forEach(function (side, index) {
                    if (side.type !== 'constructed') return;
                    var branch = rng.d6('к6 стражи бокового входа ' + (index + 1));
                    var entry = { sideId: side.id, branch: branch, trolls: null };
                    if (branch <= 4) entry.trolls = rng.d6('к6 троллей при владыке ' + (index + 1));
                    state.sideBranches.push(entry);
                });
            }
        }
        if (opts.treasure !== undefined) state.knownTreasure = opts.treasure;
        else if (opts.encounter) state.encounterLinked = true;
        if (opts.traps) state.traps = opts.traps;
        if (opts.defenders) state.defenders = opts.defenders;
        if (opts.maintainers) state.maintainers = opts.maintainers;
        if (opts.intersections) state.intersections = opts.intersections;
        if (opts.trollRunes) state.trollRunes = opts.trollRunes;
        if (opts.treasuryRolls !== undefined) state.treasuryRolls = opts.treasuryRolls;
        if (opts.hoards !== undefined) state.hoardCount = opts.hoards;
        if (opts.communalTreasure) state.communalTreasure = opts.communalTreasure;
        if (opts.removedTreasure) state.removedTreasure = opts.removedTreasure;
        if (opts.artifactState) state.artifactState = opts.artifactState;
        var check = lairValidateDecisions(state, initialValues);
        if (check.errors.length) {
            var error = new Error(check.errors.map(function (issue) { return issue.message; }).join('; '));
            error.code = 'invalid-decisions';
            error.issues = check.errors;
            throw error;
        }
        state.values = initialValues;
        if (opts.mode === 'visit') state.status = 'known';
        state.rolls = rng.log().slice(before);
        return state;
    }

    function lairBuildPopulationFromDecisions(state, values, rng) {
        var base = state.baseId;
        var popInfo = state.popInfo || {};
        function value(id) {
            if (values[id] !== undefined) return wholeCount(values[id], id);
            if (popInfo.rolled && popInfo.rolled[id] !== undefined) return wholeCount(popInfo.rolled[id], id);
            throw new Error('Нет решения: ' + id);
        }
        if (base === 'elf' || base === 'fairy') {
            var count = value('castlePopulation');
            return {
                status: 'ready',
                population: lairPopulation([{
                    key: base === 'elf' ? 'elves' : 'fairies',
                    label: base === 'elf' ? 'Эльфы замка' : 'Феи замка',
                    count: count,
                    creatureId: base,
                    category: 'rankAndFile',
                    note: 'Полное население задано Рефери; встреченный отряд не равен населению'
                }], { source: 'castle-population-referee' }),
                decisions: [],
                issues: []
            };
        }
        if (base === 'ghoul') {
            return { status: 'ready', population: lairPopulation([{ key: 'ghouls', label: 'Гули', count: value('ghouls'), creatureId: 'ghoul', category: 'rankAndFile' }], { source: 'ghoul-lair' }), decisions: [], issues: [] };
        }
        if (base === 'lycanthrope') {
            return { status: 'ready', population: lairPopulation([{ key: 'lycanthropes', label: 'Ликантропы', count: value('lycanthropes'), creatureId: state.articleId, category: 'rankAndFile' }], { source: 'lycanthrope-lair' }), decisions: [], issues: [] };
        }
        if (base === 'ogre') {
            var ogres = value('ogres');
            var females = value('ogreFemales');
            return {
                status: 'ready',
                population: lairPopulation([
                    { key: 'ogres', label: 'Огры', count: ogres, creatureId: 'ogre', category: 'rankAndFile' },
                    { key: 'ogresses', label: 'Самки огров', count: females, creatureId: 'ogre', category: 'rankAndFile' }
                ], { source: 'ogre-lair' }), decisions: [], issues: []
            };
        }
        if (base === 'tengu') {
            return { status: 'ready', population: lairPopulation([{ key: 'tengu', label: 'Воины тэнгу', count: value('tenguWarriors'), creatureId: 'tengu', category: 'rankAndFile' }], { source: 'tengu-city' }), decisions: [], issues: [] };
        }
        if (base === 'cyclops') {
            var sheep = value('sheep');
            return {
                status: 'ready',
                population: lairPopulation([
                    { key: 'cyclops', label: 'Циклоп', count: 1, creatureId: 'cyclops', category: 'leaders' },
                    { key: 'sheep', label: 'Овцы', count: sheep, creatureId: 'goat-sheep', category: 'separate' }
                ], { source: 'cyclops-cave' }), decisions: [], issues: []
            };
        }
        if (base === 'trau') {
            return { status: 'ready', population: lairPopulation([{ key: 'trau', label: 'Трау', count: value('trau'), creatureId: 'trau', category: 'rankAndFile' }], { source: 'trau-cave' }), decisions: [], issues: [] };
        }
        if (base === 'dragon') {
            var dragon = createDragonForEncounter(state.articleId === 'dragon-great' ? 'dragon-great' : 'dragon', { ageStep: value('ageStep') }, rng || createRollSource([]));
            state.popInfo.dragon = dragon;
            state.rolled.dragon = dragon;
            return {
                status: 'ready',
                population: lairPopulation([{ key: 'dragon', label: 'Вирм', count: 1, creatureId: state.articleId, category: 'leaders', dragon: dragon }], { source: 'dragon-lair' }),
                decisions: [], issues: []
            };
        }
        if (base === 'djinn' && popInfo.lairKind === 'castle') {
            var ordinary = value('ordinaryDjinn');
            return {
                status: 'ready',
                population: lairPopulation([
                    { key: 'djinns', label: 'Обычные джинны', count: ordinary, creatureId: 'djinn', category: 'rankAndFile' },
                    { key: 'djinn-lord', label: 'Повелитель джиннов', count: 1, creatureId: 'djinn', category: 'leaders' }
                ], { source: 'djinn-castle' }), decisions: [], issues: []
            };
        }
        if (values.population !== undefined) {
            return {
                status: 'ready',
                population: lairPopulation([{ key: 'inhabitants', label: 'Обитатели логова', count: value('population'), creatureId: state.articleId, category: 'rankAndFile', note: 'Численность задана Рефери' }], { source: 'referee-population' }),
                decisions: [], issues: []
            };
        }
        return { status: 'needs-decision', missing: state.decisions, decisions: state.decisions, issues: [], note: 'Нет сборщика населения для решения' };
    }

    function lairResolvePopulation(state, values, rng) {
        var popInfo = state.popInfo || {};
        if (state.population && state.status === 'ready') {
            return { status: 'ready', population: state.population, guardDetails: state.guardDetails || null, known: true, cached: true };
        }
        if (state.population && popInfo.status === 'ready') {
            return { status: 'ready', population: state.population, guardDetails: state.guardDetails || null, known: true };
        }
        if (popInfo.needsBuild && popInfo.party) {
            var built = faeFinishParty(popInfo.party, values);
            if (!built || built.status !== 'ready') {
                return {
                    status: 'needs-decision',
                    missing: (built && built.decisions) || state.decisions,
                    issues: (built && built.issues) || [],
                    note: 'Отряд ждёт решения Рефери; завершённые броски сохранены'
                };
            }
            return {
                status: 'ready',
                population: lairPopulation(built, { source: 'fae-population', rng: false, partyKind: built.kind, partyPeople: built.people }),
                guardDetails: built.guardDetails || state.guardDetails || null,
                generated: true
            };
        }
        if (popInfo.status === 'needs-decision') {
            var builtPop = lairBuildPopulationFromDecisions(state, values, rng);
            if (builtPop.status === 'ready') {
                state.generated.population = false;
                return builtPop;
            }
            return builtPop;
        }
        if (state.population) return { status: 'ready', population: state.population, guardDetails: state.guardDetails || null, known: true };
        return { status: 'invalid', issues: [{ code: 'no-population', message: 'Население логова не определено' }] };
    }

    function trollLordCount(population) {
        if (!population) return 0;
        var roles = population.byRole;
        return (roles['troll-lords'] || 0) + (roles['troll-lord-magi'] || 0);
    }

    function lairMastersFromPopulation(state) {
        var pop = state.population;
        if (!pop) return { masters: [], note: 'Население не определено' };
        var masters = [];
        var base = lairBaseId(state.articleId);
        if (base === 'dwarf') {
            var masterCount = (pop.byRole['rune-masters'] || 0);
            var lordCount = (pop.byRole['rune-lords'] || 0);
            var kingCount = (pop.byRole['king'] || 0);
            var i;
            for (i = 0; i < masterCount; i++) {
                masters.push(lairCreateMaster({
                    id: 'dwarf-rune-master-' + (i + 1), name: 'Мастер рун ' + (i + 1), people: 'dwarf', role: 'rune-master', limit: 12,
                    knownRunes: faeRepertoire('dwarf', 'dwarf-rune-master').runes, permanentMastery: true
                }));
            }
            for (i = 0; i < lordCount; i++) {
                masters.push(lairCreateMaster({
                    id: 'dwarf-rune-lord-' + (i + 1), name: 'Владыка рун ' + (i + 1), people: 'dwarf', role: 'rune-lord', limit: 18,
                    knownRunes: faeRepertoire('dwarf', 'dwarf-rune-lord').runes, permanentMastery: true
                }));
            }
            for (i = 0; i < kingCount; i++) {
                masters.push(lairCreateMaster({
                    id: 'dwarf-king-' + (i + 1), name: 'Король дварфов', people: 'dwarf', role: 'king', limit: 24,
                    knownRunes: faeRepertoire('dwarf', 'dwarf-king').runes, permanentMastery: true
                }));
            }
        } else if (base === 'troll') {
            var lords = trollLordCount(pop);
            var trollKing = pop.byRole['troll-king'] || 0;
            var known = state.trollRunes || [];
            for (var t = 0; t < lords; t++) {
                masters.push(lairCreateMaster({
                    id: 'troll-lord-' + (t + 1), name: 'Владыка троллей ' + (t + 1), people: 'troll', role: 'lord', limit: 18,
                    knownRunes: known.slice(), permanentMastery: false
                }));
            }
            for (var k = 0; k < trollKing; k++) {
                masters.push(lairCreateMaster({
                    id: 'troll-king-' + (k + 1), name: 'Король троллей', people: 'troll', role: 'king', limit: 24,
                    knownRunes: known.slice(), permanentMastery: false
                }));
            }
            if (!known.length) {
                masters.forEach(function (m) {
                    m.authorizedMaintainers = true;
                    m.note = 'Владыка может возобновлять существующие узоры логова, но не создавать новые без знания Руны';
                });
            }
        }
        return { masters: masters, base: base };
    }

    function lairCapableMaster(masters, runeId) {
        return masters.filter(function (m) { return (m.knownRunes || []).indexOf(runeId) >= 0; })[0] || masters[0] || null;
    }

    function lairBuildMagic(state, values, rng) {
        var cls = lairClass(state.articleId);
        if (cls.defenses !== 'dwarf' && cls.defenses !== 'troll') {
            var special = state.popInfo || {};
            if (baseLairDefenseSpecial(state)) return baseLairDefenseSpecial(state);
            return { status: 'none', patterns: [], masters: [], planned: state.runePlan || [], note: 'Особые магические защиты статьёй не заданы' };
        }
        var base = lairBaseId(state.articleId);
        var people = cls.defenses;
        var built = lairMastersFromPopulation(state);
        var masters = built.masters;
        var patterns = [];
        var incomplete = [];
        var assigned = [];
        function assign(pattern, placement, entranceId) {
            pattern.placement = placement;
            pattern.entranceId = entranceId || null;
            if (pattern.status !== 'charged') {
                incomplete.push(pattern);
                patterns.push(pattern);
                return;
            }
            var chosen = null;
            for (var i = 0; i < masters.length; i++) {
                var m = masters[i];
                if ((m.knownRunes || []).indexOf(pattern.runeId) < 0 && !(m.people === 'troll' && m.role === 'lord')) continue;
                var capacity = lairRuneCapacity(m);
                if (capacity.available >= pattern.cost) { chosen = m; break; }
            }
            if (!chosen) {
                pattern.unassigned = true;
                pattern.note = 'Нет доступной ёмкости или знающего мастера; узор не считается распределённым';
                incomplete.push(pattern);
                patterns.push(pattern);
                return;
            }
            if ((chosen.knownRunes || []).indexOf(pattern.runeId) < 0) {
                pattern.status = 'incomplete';
                pattern.code = 'unknown-rune';
                pattern.note = 'Владыка троллей может возобновлять, но не создавать новую Руну без знания';
                incomplete.push(pattern);
                patterns.push(pattern);
                return;
            }
            var attached = lairAttachPattern(chosen, pattern);
            if (attached.status !== 'attached') {
                pattern.unassigned = true;
                pattern.note = 'Недостаточно доступной ёмкости';
                incomplete.push(pattern);
                patterns.push(pattern);
                return;
            }
            attached.pattern.lairOwned = true;
            attached.pattern.placement = placement;
            attached.pattern.entranceId = entranceId || null;
            m = chosen;
            if (people === 'troll' && m.role === 'lord') {
                attached.pattern.authorizedMaintainers = (attached.pattern.authorizedMaintainers || []).concat([m.id]);
            }
            assigned.push(attached.pattern);
            patterns.push(attached.pattern);
        }
        (state.runePlan || []).forEach(function (rune) {
            var trap = null;
            if (rune.id === 'rune-traps') {
                trap = state.traps && state.traps[rune.entranceId] ? state.traps[rune.entranceId] : null;
            }
            var pattern = lairCreatePattern({
                id: 'guard-' + (patterns.length + 1),
                runeId: rune.id,
                mode: 'guard',
                master: lairCapableMaster(masters, rune.id),
                carrier: 'structure',
                focus: rune.entranceId,
                protectedArea: rune.placement,
                protectedCreatures: state.defenders || [],
                validTargets: 'враги охраняемого',
                defenders: state.defenders || [],
                trigger: 'нарушитель в охраняемой области',
                trap: trap,
                authorizedMaintainers: state.maintainers || []
            });
            if (rune.selected) pattern.selected = true;
            if (rune.fixed) pattern.fixed = true;
            assign(pattern, rune.placement, rune.entranceId);
        });
        // Дверные и перекрёстковые проверки — только для действительных элементов.
        var doorElements = lairDoorElements(state);
        doorElements.forEach(function (element) {
            var key = 'door:' + element.id;
            var check = state.checks[key];
            if (!check) {
                check = lairDoorCheck(rng.d2d6('2к6 двери ' + element.label));
                state.checks[key] = check;
            }
            if (!check.rune) return;
            var rune = lairRollRuneAt(state, people, rng, key + ':rune');
            var pattern = lairCreatePattern({
                id: 'guard-' + (patterns.length + 1),
                runeId: rune.id,
                mode: 'guard',
                master: lairCapableMaster(masters, rune.id),
                carrier: 'structure',
                focus: element.id,
                protectedArea: element.label,
                defenders: state.defenders || [],
                trigger: 'открытие двери или враждебное намерение',
                trap: rune.id === 'rune-traps' ? (state.traps && state.traps[element.id] ? state.traps[element.id] : null) : null
            });
            pattern.check = check;
            assign(pattern, 'door', element.id);
        });
        var intersections = state.intersections || [];
        intersections.forEach(function (element, index) {
            var key = 'intersection:' + (element.id || index);
            var check = state.checks[key];
            if (!check) {
                check = lairIntersectionCheck(rng.d2d6('2к6 перекрёстка ' + (index + 1)));
                state.checks[key] = check;
            }
            if (!check.rune) return;
            var rune = lairRollRuneAt(state, people, rng, key + ':rune');
            var pattern = lairCreatePattern({
                id: 'guard-' + (patterns.length + 1),
                runeId: rune.id,
                mode: 'guard',
                master: lairCapableMaster(masters, rune.id),
                carrier: 'structure',
                focus: element.id || ('intersection-' + (index + 1)),
                protectedArea: 'перекрёсток',
                defenders: state.defenders || [],
                trigger: 'нарушитель на перекрёстке',
                trap: rune.id === 'rune-traps' ? (state.traps && state.traps[element.id] ? state.traps[element.id] : null) : null
            });
            pattern.check = check;
            assign(pattern, 'intersection', element.id || ('intersection-' + (index + 1)));
        });
        return {
            status: patterns.length ? (incomplete.length ? 'partial' : 'ready') : 'none',
            people: people,
            masters: masters.map(function (m) { return { id: m.id, name: m.name, people: m.people, role: m.role, limit: m.limit, tension: m.tension, knownRunes: m.knownRunes, capacity: lairRuneCapacity(m) }; }),
            patterns: patterns,
            incomplete: incomplete,
            planned: state.runePlan || [],
            checks: state.checks,
            note: 'Заряженные узоры учитываются за последним зарядившим мастером; постоянные фокусы — за создателем'
        };
    }

    function baseLairDefenseSpecial(state) {
        var base = lairBaseId(state.articleId);
        var info = state.popInfo || {};
        if (base === 'anakim') {
            return { status: 'referee', kind: 'anakim-castle', permanentSpells: { status: 'referee', count: 'к6', group: 'dark', note: 'к6 постоянных Чар Тьмы; конкретные формулы выбирает Рефери' }, source: 'Приложение I. Анаким. Замок' };
        }
        if (base === 'djinn' && (info.lairKind || (state.startOptions && state.startOptions.lairKind)) === 'castle') {
            return { status: 'resolved', kind: 'djinn-castle', permanentSpells: info.spells || [], count: (info.rolled && info.rolled.permanentSpells) || 0, source: 'Приложение I. Джинн. Замок' };
        }
        if (base === 'ifrit') {
            var ifrit = info.ifrit || {};
            return { status: 'referee', kind: 'ifrit-cave', permanentSpells: { status: 'referee', count: ifrit.permanentSpells ? ifrit.permanentSpells.count : null, note: 'к6 + 4 постоянных Чары; не менее четырёх служат заточению' }, source: 'Приложение I. Ифрит' };
        }
        return null;
    }

    function lairRollRuneAt(state, people, rng, key) {
        var rune = state.checks[key];
        if (rune) return rune;
        var total = rng.d2d6('2к6 Руны ' + key);
        var branch = null;
        if (total === 7 && people === 'dwarf') branch = rng.d6('к6 ветви Руны ' + key);
        rune = lairGuardTable(people, total, branch);
        state.checks[key] = rune;
        return rune;
    }

    function lairDoorElements(state) {
        var structure = state.structure || {};
        var out = [];
        if (structure.kind === 'dwarf-cave-complex' && structure.chambersPerLevel !== null) {
            for (var l = 0; l < (structure.levelCount || 0); l++) {
                for (var c = 0; c < structure.chambersPerLevel; c++) {
                    out.push({ id: 'level-' + (l + 1) + '-chamber-' + (c + 1), label: 'Дверь помещения ' + (l + 1) + '.' + (c + 1) });
                }
            }
            out.push({ id: 'throne-room-door', label: 'Дверь тронного зала' });
        } else if (structure.kind === 'troll-cave-complex') {
            out.push({ id: 'main-communal-door', label: 'Вход в общую пещеру' });
            var lords = trollLordCount(state.population);
            for (var i = 0; i < lords; i++) out.push({ id: 'lord-' + (i + 1) + '-door', label: 'Дверь покоев владыки ' + (i + 1) });
            if (state.population && state.population.byRole['troll-king']) out.push({ id: 'king-door', label: 'Дверь покоев короля' });
            out.push({ id: 'hoard-door', label: 'Дверь кладовой' });
        }
        return out;
    }

    // ---------- treasure ----------

    function lairHoardFromCounts(counts, opts) {
        opts = opts || {};
        var keys = ['bronze', 'silver', 'gold', 'magic', 'gems', 'jewelry', 'books', 'other'];
        var normal = {};
        keys.forEach(function (key) { normal[key] = wholeCount((counts && counts[key]) || 0, 'Количество ' + key); });
        var hoard = {
            type: 'hoard',
            profile: opts.profile || 'lair-counts',
            ageStep: 1,
            maximum: false,
            interests: [],
            baseCounts: Object.assign({}, normal),
            baseRolls: [],
            countMultiplier: 1,
            counts: normal,
            coins: { bronze: normal.bronze, silver: normal.silver, gold: normal.gold },
            slots: { magic: normal.magic, gems: normal.gems, jewelry: normal.jewelry, books: normal.books, other: normal.other },
            items: { magic: [], gems: [], jewelry: [], books: [], other: [] },
            state: opts.state || null,
            source: opts.source || 'Приложение III; количества заданы известными значениями',
            notes: []
        };
        return hoard;
    }

    // Resumable quantities extend the existing lazy hoard, never regenerate it.
    var PROFILE_CATEGORIES = ['bronze', 'silver', 'gold', 'gems', 'jewelry', 'other', 'magic', 'books'];
    function treasureProfileSources(entry) {
        if (entry.profile) return [{ id: 'profile', profile: entry.profile }];
        var sources = [];
        if (entry.outsideProfile) sources.push({ id: 'outside', profile: entry.outsideProfile });
        if (entry.lairExtraProfile) sources.push({ id: 'lair-extra', profile: entry.lairExtraProfile });
        if (entry.ranges) sources.push({ id: 'communal', profile: {
            coins: [{ metal: 'gold', min: entry.ranges.gold[0], max: entry.ranges.gold[1] }],
            gems: { min: entry.ranges.gems[0], max: entry.ranges.gems[1] },
            things: { min: entry.ranges.things[0], max: entry.ranges.things[1] }
        } });
        return sources;
    }
    function profileFields(profile) {
        var fields = (profile.coins || []).map(function (v, i) {
            return { id: 'coin-' + i, category: v.metal, spec: v };
        });
        ['gems', 'jewelry', 'things', 'magic', 'books'].forEach(function (key) {
            if (profile[key] !== undefined) fields.push({ id: key, category: key === 'things' ? 'other' : key, spec: profile[key] });
        });
        return fields;
    }
    function profileQuantity(spec) {
        var value = spec && spec.count !== undefined ? spec.count : spec;
        if (typeof value === 'number') return { fixed: value, min: value, max: value };
        if (!value || typeof value !== 'object') throw new Error('В профиле отсутствует количество сокровищ.');
        if (value.dice && !['d6', 'd3'].includes(value.dice)) throw new Error('В профиле не указана поддерживаемая кость.');
        var min = value.min === undefined ? 1 : value.min;
        var max = value.max === undefined ? (value.dice === 'd3' ? 3 : 6) : value.max;
        if (!isWholeNumber(min) || !isWholeNumber(max) || min < 0 || max < min) throw new Error('Неверные границы количества сокровищ.');
        return { min: min, max: max, dice: value.dice || null };
    }
    function profileAppend(hoard, amounts) {
        var added = {};
        amounts.forEach(function (a) {
            var category = a.category, quantity = a.quantity;
            if (!quantity) return;
            added[category] = (added[category] || 0) + quantity;
            var old = hoard.counts[category] || 0;
            if (!Number.isSafeInteger(old + added[category])) throw new Error('Слишком большое количество сокровищ.');
        });
        amounts.forEach(function (a) {
            var category = a.category, quantity = a.quantity;
            if (!quantity) return;
            var offset = hoard.slots[category] || 0;
            hoard.counts[category] += quantity;
            hoard.baseCounts[category] += quantity;
            if (['bronze', 'silver', 'gold'].includes(category)) hoard.coins[category] += quantity;
            else {
                hoard.slots[category] += quantity;
                if (a.valueMultiplier !== 1) {
                    var plans = hoard.campaignValueRanges || (hoard.campaignValueRanges = {});
                    (plans[category] || (plans[category] = [])).push({ from: offset, to: offset + quantity, multiplier: a.valueMultiplier });
                }
            }
        });
    }
    function validateProfileResolution(resolution) {
        if (!resolution || resolution.version !== 1 || !Array.isArray(resolution.sources) || !Array.isArray(resolution.components)) throw new Error('Повреждены решения о сокровищах.');
        var ids = new Set();
        resolution.components.forEach(function (d) {
            if (!d || typeof d.id !== 'string' || ids.has(d.id) || !PROFILE_CATEGORIES.includes(d.category)
                || !isWholeNumber(d.population) || d.population < 0
                || (d.qualifyingCount !== null && (!isWholeNumber(d.qualifyingCount) || d.qualifyingCount < 0 || d.qualifyingCount > d.population))
                || !isWholeNumber(d.min) || !isWholeNumber(d.max) || d.min < 0 || d.max < d.min
                || !isWholeNumber(d.quantityMultiplier) || d.quantityMultiplier < 1
                || !isWholeNumber(d.valueMultiplier) || d.valueMultiplier < 1
                || !['pending', 'resolved', 'absent', 'historical'].includes(d.status)) throw new Error('Повреждено количество сокровищ.');
            ids.add(d.id);
            if (d.status === 'resolved' || d.status === 'absent') {
                if (!isWholeNumber(d.amount) || d.amount < d.min * d.qualifyingCount || d.amount > d.max * d.qualifyingCount
                    || d.generatedQuantity !== d.amount * d.quantityMultiplier) throw new Error('Неверный итог количества сокровищ.');
            }
        });
        if (resolution.complete !== !resolution.components.some(function (d) { return d.status === 'pending'; })) throw new Error('Неверный статус завершения сокровищ.');
        return resolution;
    }
    function prepareTreasureProfile(entry, rng) {
        if (entry.profileResolution) { validateProfileResolution(entry.profileResolution); return entry; }
        var population = entry.count === undefined && entry.ranges ? 1 : entry.count;
        var multiplier = entry.multiplier || 1;
        if (!isWholeNumber(population) || population < 0 || !isWholeNumber(multiplier) || multiplier < 1) throw new Error('Неверная численность владельцев сокровищ.');
        var sources = treasureProfileSources(entry);
        if (!sources.length) throw new Error('Профиль сокровищ не найден.');
        // Validate every specification before the first presence or quantity roll.
        sources.forEach(function (s) { profileFields(s.profile).forEach(function (f) {
            if (!PROFILE_CATEGORIES.includes(f.category)) throw new Error('Неизвестный вид сокровищ.');
            profileQuantity(f.spec);
        }); });
        var historical = !!entry.hoard;
        var resolution = { version: 1, population: population, sources: [], components: [], complete: false,
            reconciliationRequired: historical, legacyLabels: (entry.unexpanded || []).slice() };
        var amounts = [];
        sources.forEach(function (source) {
            var profile = source.profile;
            var eligible = [], presenceChecks = [];
            if (!historical) for (var n = 0; n < population; n++) {
                // У первого владельца наличие уже могло определиться при встрече.
                var check = profile.on2d6 ? ((n === 0 ? entry.firstPresence : null) ?? rng.d2d6('Наличие сокровищ')) : null;
                var present = check === null || (check >= profile.on2d6.min && check <= profile.on2d6.max);
                if (check !== null) presenceChecks.push({ inhabitant: n, sum: check, present: present });
                if (present) eligible.push(n);
            }
            resolution.sources.push({ id: source.id, profile: lairClone(profile), population: population,
                qualifyingCount: historical && profile.on2d6 ? null : (historical ? population : eligible.length), presenceChecks: presenceChecks,
                historical: historical });
            profileFields(profile).forEach(function (field) {
                var spec = field.spec, quantity = profileQuantity(spec);
                var conditional = !!(profile.on2d6 || (spec && spec.onD6));
                var qualified = historical ? (conditional ? null : population) : eligible.length;
                var checks = [];
                var members = eligible;
                if (!historical && spec && spec.onD6) {
                    members = eligible.filter(function (inhabitant) {
                        var face = rng.d6('Наличие: ' + field.id);
                        var present = face >= spec.onD6.min && face <= spec.onD6.max;
                        checks.push({ inhabitant: inhabitant, face: face, present: present });
                        return present;
                    });
                    qualified = members.length;
                }
                var d = { id: source.id + ':' + field.id, sourceId: source.id, category: field.category,
                    metal: ['bronze', 'silver', 'gold'].includes(field.category) ? field.category : null,
                    population: population, qualifyingCount: qualified, min: quantity.min, max: quantity.max,
                    quantityMultiplier: multiplier, valueMultiplier: spec.valueMultiplier || 1,
                    status: 'pending', amount: null, generatedQuantity: 0, presenceChecks: checks, quantityRolls: [] };
                if (historical) {
                    // Existing explicit rolls and items are authoritative, even after collection.
                    if (quantity.dice || quantity.fixed !== undefined) d.status = 'historical';
                } else if (qualified === 0 || quantity.dice || quantity.fixed !== undefined) {
                    var total = 0;
                    members.forEach(function (inhabitant) {
                        var value = quantity.fixed !== undefined ? quantity.fixed : rng[quantity.dice](field.id);
                        total += value;
                        if (quantity.dice) d.quantityRolls.push({ inhabitant: inhabitant, value: value });
                    });
                    d.amount = total; d.generatedQuantity = total * multiplier;
                    d.status = qualified === 0 ? 'absent' : 'resolved';
                    amounts.push({ category: d.category, quantity: d.generatedQuantity, valueMultiplier: d.valueMultiplier });
                }
                resolution.components.push(d);
            });
        });
        resolution.complete = !resolution.components.some(function (d) { return d.status === 'pending'; });
        validateProfileResolution(resolution);
        var hoard = entry.hoard || lairHoardFromCounts({}, { profile: entry.ranges ? 'troll-tribe' : 'fae-known' });
        profileAppend(hoard, amounts);
        entry.hoard = hoard; entry.profileResolution = resolution;
        entry.status = resolution.complete ? 'resolved' : 'partially-expanded';
        return entry;
    }
    function completeTreasureProfile(entry, decisions, options) {
        options = options || {};
        var resolution = validateProfileResolution(entry.profileResolution);
        if (resolution.reconciliationRequired && !options.reconcile) throw new Error('Подтвердите сверку сохранившихся сокровищ. Исторические броски не восстанавливаются.');
        var changes = [];
        Object.keys(decisions || {}).forEach(function (id) {
            var d = resolution.components.find(function (part) { return part.id === id; });
            if (!d || d.status !== 'pending') throw new Error('Это количество уже определено или отсутствует в профиле.');
            var input = decisions[id], amount = typeof input === 'number' ? input : input && input.amount;
            var qualified = d.qualifyingCount === null ? input && input.qualifyingCount : d.qualifyingCount;
            if (!isWholeNumber(qualified) || qualified < 0 || qualified > d.population) throw new Error('Укажите действительное число владельцев сокровищ.');
            if (!isWholeNumber(amount) || amount < d.min * qualified || amount > d.max * qualified
                || !Number.isSafeInteger(amount * d.quantityMultiplier)) throw new Error('Количество сокровищ вне допустимого диапазона.');
            changes.push({ decision: d, qualified: qualified, amount: amount, category: d.category,
                quantity: amount * d.quantityMultiplier, valueMultiplier: d.valueMultiplier });
        });
        if (!changes.length) throw new Error('Укажите хотя бы одно оставшееся количество.');
        // Validate all inputs together before touching the canonical collection.
        profileAppend(entry.hoard, changes);
        changes.forEach(function (change) {
            var d = change.decision;
            d.qualifyingCount = change.qualified; d.amount = change.amount; d.generatedQuantity = change.quantity;
            d.status = change.qualified ? 'resolved' : 'absent';
        });
        resolution.reconciliationRequired = false;
        resolution.complete = !resolution.components.some(function (d) { return d.status === 'pending'; });
        entry.status = resolution.complete ? 'resolved' : 'partially-expanded';
        delete entry.unexpanded;
        return entry;
    }

    function lairTreasureEntry(id, category, fields) {
        return Object.assign({ id: id, category: category, status: 'aggregate' }, fields || {});
    }

    function lairBuildTreasure(state, values, rng) {
        if (state.treasure && (state.treasure.final || (state.treasure.entries || []).some(function (entry) { return entry.hoard || entry.profileResolution; })
            || (state.treasure.communal && state.treasure.communal.hoard))) return state.treasure;
        var cls = lairClass(state.articleId);
        var known = state.knownTreasure;
        if (known) {
            if (known.entries) {
                state.treasure = Object.assign({}, known, { status: known.status || 'known', final: true, source: known.source || 'known' });
                state.treasure.note = state.treasure.note || 'Известная добыча не перегенерируется';
            } else {
                state.treasure = { status: 'known', final: true, source: 'known', entries: [known], note: 'Известная добыча не перегенерируется' };
            }
            return state.treasure;
        }
        var base = lairBaseId(state.articleId);
        var pop = state.population || { roles: [], byRole: {} };
        var entries = [];
        function add(entry) { entries.push(entry); }
        if (cls.treasure === 'goblin') {
            var gobMultiplier = state.outside ? 1 : 2;
            add(lairTreasureEntry('goblin-unarmored', 'individual', {
                owner: 'Гоблины без доспехов', roleKey: 'unarmored', count: pop.byRole['unarmored'] || 0,
                profile: { coins: [{ metal: 'bronze', dice: 'd6', min: 1, max: 6 }] }, multiplier: gobMultiplier, carried: true, storage: 'при себе',
                source: 'Приложение I. Гоблин. Добыча; в логове количество удваивается'
            }));
            add(lairTreasureEntry('goblin-armored', 'individual', {
                owner: 'Гоблины в кожаных доспехах', roleKey: 'armored', count: pop.byRole['armored'] || 0,
                profile: { coins: [{ metal: 'bronze', min: 10, max: 100 }] }, multiplier: gobMultiplier, carried: true, storage: 'при себе',
                source: 'Приложение I. Гоблин. Добыча; в логове количество удваивается'
            }));
            add(lairTreasureEntry('goblin-king', 'individual', {
                owner: 'Гоблинский король', roleKey: 'king', count: pop.byRole['king'] || 0,
                profile: FAE_TREASURE.goblin.king, multiplier: gobMultiplier, carried: true, storage: 'при короле',
                source: 'Приложение I. Гоблин. Добыча короля; в логове количество удваивается'
            }));
            state.treasure = { status: 'aggregate', final: true, entries: entries, multiplier: gobMultiplier, equipment: FAE_EQUIPMENT.goblin, note: state.outside ? 'При наружном отряде' : 'Количество сокровищ в гоблинском логове удваивается' };
            return state.treasure;
        }
        if (cls.treasure === 'dwarf') {
            var profiles = FAE_TREASURE.dwarf.castes;
            Object.keys(profiles).forEach(function (caste) {
                var roleKey = caste === 'dwarf' ? 'dwarves' : (caste === 'dwarf-rune-master' ? 'rune-masters' : (caste === 'dwarf-rune-lord' ? 'rune-lords' : 'king'));
                add(lairTreasureEntry('dwarf-' + caste, 'individual', {
                    owner: caste, roleKey: roleKey, count: pop.byRole[roleKey] || 0,
                    profile: state.outside ? profiles[caste].outside : profiles[caste].lair || profiles[caste],
                    stored: true, storage: caste === 'dwarf-king' ? 'тронный зал и тайники' : 'личные покои',
                    valueMultipliersApplyTo: 'items',
                    source: 'Приложение I. Дварф. Сокровища; множители относятся к стоимости предметов'
                }));
            });
            state.treasure = { status: 'aggregate', final: true, entries: entries, equipment: FAE_EQUIPMENT.dwarf, valueMultipliersApplyTo: 'items', note: 'Множители дварфов применяются к стоимости предметов, а не к количеству' };
            return state.treasure;
        }
        if (cls.treasure === 'troll') {
            add(lairTreasureEntry('troll-rank', 'individual', { owner: 'Рядовые тролли', roleKey: 'trolls', count: pop.byRole['trolls'] || 0, profile: FAE_TREASURE.troll.rank, condition: 'на 11–12 (2к6)', carried: true, storage: 'при себе' }));
            add(lairTreasureEntry('ogre-rank', 'individual', { owner: 'Огры', roleKey: 'ogres', count: pop.byRole['ogres'] || 0, profile: FAE_TREASURE.troll.ogre, condition: 'на 11–12 (2к6)', carried: true, storage: 'при себе' }));
            add(lairTreasureEntry('trau-rank', 'individual', { owner: 'Трау', roleKey: 'trau', count: pop.byRole['trau'] || 0, profile: FAE_TREASURE.troll.trau, condition: 'на 11–12 (2к6)', carried: true, storage: 'при себе' }));
            add(lairTreasureEntry('troll-lords', 'additional', {
                owner: 'Владыки', roleKey: 'troll-lords', count: trollLordCount(pop),
                outsideProfile: FAE_TREASURE.troll.lord.outside, lairExtraProfile: FAE_TREASURE.troll.lord.lairExtra,
                additionalInLair: true, stored: true, storage: 'покои и тайники',
                carriedBy: 'rank-troll', onBehalfOf: 'lord', jewelryWornByOwner: true
            }));
            add(lairTreasureEntry('troll-king', 'additional', {
                owner: 'Король троллей', roleKey: 'troll-king', count: pop.byRole['troll-king'] || 0,
                outsideProfile: FAE_TREASURE.troll.king.outside, lairExtraProfile: FAE_TREASURE.troll.king.lairExtra,
                additionalInLair: true, stored: true, storage: 'покои и тайники',
                carriedBy: 'trau-or-ogre', onBehalfOf: 'king', jewelryWornByOwner: true
            }));
            var communal;
            var supplied = state.communalTreasure || values.communalTreasure;
            if (supplied) {
                communal = {
                    status: 'resolved',
                    hoard: lairHoardFromCounts({
                        gold: supplied.gold !== undefined ? supplied.gold : supplied.coins && supplied.coins.gold,
                        gems: supplied.gems,
                        other: supplied.other !== undefined ? supplied.other : supplied.things
                    }, { profile: 'troll-tribe', state: state.artifactState }),
                    guard: (state.structure && state.structure.hoardGuard) || null,
                    source: 'Приложение I. Тролль. Общий клад племени'
                };
            } else {
                communal = {
                    status: 'needs-decision',
                    ranges: { gold: [100, 600], gems: [1, 100], things: [1, 10] },
                    guard: (state.structure && state.structure.hoardGuard) || null,
                    note: 'Диапазоны без явной кости: количества определяет Рефери; известный клад не перегенерируется'
                };
            }
            state.treasure = { status: 'aggregate', final: communal.status === 'resolved', entries: entries, communal: communal, equipment: FAE_EQUIPMENT.troll, note: 'Походные сокровища отделены от дополнительных в логове' };
            return state.treasure;
        }
        if (cls.treasure === 'hoard:anakim') {
            state.treasure = { status: 'resolved', final: true, entries: [{ id: 'anakim-hoard', category: 'communal', hoard: anakimHoard({ state: state.artifactState }, rng), source: 'Приложение I. Анаким. Клад' }] };
            return state.treasure;
        }
        if (cls.treasure === 'hoard:ghoul') {
            var ghouls = pop.byRole['ghouls'] || 0;
            state.treasure = { status: 'resolved', final: true, entries: [
                { id: 'ghoul-hoard', category: 'communal', hoard: ghoulHoard({ ghouls: ghouls, state: state.artifactState }, rng), source: 'Приложение I. Гуль. Сокровища', note: 'Клад включает к6 бронзовых за каждого гуля' }
            ] };
            return state.treasure;
        }
        if (cls.treasure === 'hoard:djinn') {
            var info = state.popInfo || {};
            var djinnLairKind = info.lairKind || (state.startOptions && state.startOptions.lairKind) || null;
            var hoards = [];
            if (djinnLairKind === 'castle') {
                var ordinary = pop.byRole['djinns'] || 0;
                for (var o = 0; o < ordinary; o++) hoards.push(djinnHoard({ state: state.artifactState }, rng));
                hoards.push(djinnHoard({ lord: true, state: state.artifactState }, rng));
            } else {
                var count = info.hoardCount === null || info.hoardCount === undefined ? (state.hoardCount === undefined ? 0 : state.hoardCount) : info.hoardCount;
                for (var d = 0; d < count; d++) hoards.push(djinnHoard({ state: state.artifactState }, rng));
            }
            state.treasure = { status: 'resolved', final: true, entries: hoards.map(function (h, i) { return { id: 'djinn-hoard-' + (i + 1), category: i === hoards.length - 1 && djinnLairKind === 'castle' ? 'communal' : 'stored', hoard: h, source: 'Приложение I. Джинн. Клад' }; }) };
            return state.treasure;
        }
        if (cls.treasure === 'hoard:ifrit') {
            var ifritInfo = state.popInfo || {};
            state.treasure = { status: 'resolved', final: true, entries: [{
                id: 'ifrit-hoard', category: 'communal',
                hoard: ifritHoard({ trapped: ifritInfo.ifrit ? ifritInfo.ifrit.trapped : false, trapMultiplier: ifritInfo.ifrit ? ifritInfo.ifrit.multiplier : 1, state: state.artifactState }, rng),
                source: 'Приложение I. Ифрит. Сокровища'
            }] };
            return state.treasure;
        }
        if (cls.treasure === 'hoard:naga') {
            var nagas = pop.byRole['nagas'] || 0;
            var nagaHoards = [];
            for (var n = 0; n < nagas; n++) nagaHoards.push(nagaHoard({ state: state.artifactState }, rng));
            state.treasure = { status: 'resolved', final: true, entries: [
                { id: 'naga-gems', category: 'individual', gems: (state.popInfo && state.popInfo.gems) || [], note: 'Самоцвет во лбу каждой наги отдельно от кладов' }
            ].concat(nagaHoards.map(function (h, i) { return { id: 'naga-hoard-' + (i + 1), category: 'stored', hoard: h, source: 'Приложение I. Нага. Дворец' }; })) };
            return state.treasure;
        }
        if (cls.treasure === 'hoard:rakshasa') {
            state.treasure = { status: 'resolved', final: true, entries: [{ id: 'rakshasa-hoard', category: 'communal', hoard: rakshasaHoard({ state: state.artifactState }, rng), source: 'Приложение I. Ракшас. Сокровища' }] };
            return state.treasure;
        }
        if (cls.treasure === 'hoard:dragon') {
            var dragonRole = pop.roles.filter(function (r) { return r.dragon; })[0];
            var dragon = (state.popInfo && state.popInfo.dragon) || (dragonRole ? dragonRole.dragon : null);
            if (!dragon || !dragon.ageStep) {
                state.treasure = { status: 'needs-decision', final: false, entries: [], note: 'Клад вирма требует возрастной ступени' };
                return state.treasure;
            }
            state.treasure = { status: 'resolved', final: true, entries: [{ id: 'dragon-hoard', category: 'communal', hoard: dragonHoardFor(dragon, { state: state.artifactState }, rng), source: 'Приложение I. Дракон. Клад' }] };
            return state.treasure;
        }
        if (cls.treasure.indexOf('caches:') === 0) {
            var cacheCount = Number(cls.treasure.slice('caches:'.length));
            var trigger = null;
            var roll = null;
            if (base === 'dryad') {
                roll = values.dryadTreasureRoll !== undefined ? values.dryadTreasureRoll : rng.d2d6('2к6 сокровищ дриад');
                trigger = roll >= 8;
            } else if (base === 'nymph') {
                roll = values.nymphTreasureRoll !== undefined ? values.nymphTreasureRoll : rng.d2d6('2к6 сокровищ нимф');
                trigger = roll >= 7 && roll <= 8;
            } else if (base === 'minotaur') {
                roll = values.minotaurTreasureRoll !== undefined ? values.minotaurTreasureRoll : rng.d2d6('2к6 сокровищ минотавра');
                trigger = roll >= 4 && roll <= 5;
            } else if (base === 'sphinx') {
                roll = values.sphinxTreasureRoll !== undefined ? values.sphinxTreasureRoll : rng.d2d6('2к6 сокровищ сфинкса');
                trigger = roll >= 4 && roll <= 5;
            } else {
                trigger = true;
            }
            if (!trigger) {
                state.treasure = { status: 'none', final: true, entries: [], roll: roll, note: 'Проверка не дала добычи' };
                return state.treasure;
            }
            var caches = [];
            for (var c = 0; c < cacheCount; c++) caches.push(rollCache({ state: state.artifactState }, rng));
            state.treasure = { status: 'resolved', final: true, entries: caches.map(function (cache, i) { return { id: 'cache-' + (i + 1), category: 'stored', cache: cache, source: 'Приложение III. Что лежит в логове' }; }), roll: roll };
            return state.treasure;
        }
        if (cls.treasure === 'griffin') {
            var rolls = rng.d6('к6 бросков сокровищ гнезда грифона');
            var griffinCaches = [];
            for (var gc = 0; gc < rolls; gc++) griffinCaches.push(rollCache({ state: state.artifactState }, rng));
            state.treasure = { status: 'resolved', final: true, entries: griffinCaches.map(function (cache, i) { return { id: 'griffin-cache-' + (i + 1), category: 'stored', cache: cache, source: 'Приложение I. Грифон. Гнездо' }; }), rolls: rolls };
            return state.treasure;
        }
        if (cls.treasure === 'roc-gems') {
            state.treasure = { status: 'resolved', final: true, entries: [{ id: 'roc-nest', category: 'stored', nest: rocNestTreasure(rng), source: 'Приложение I. Рух. Сокровища' }] };
            return state.treasure;
        }
        if (cls.treasure === 'special:ogre') {
            state.treasure = { status: 'aggregate', final: true, entries: [lairTreasureEntry('ogre-money', 'individual', { owner: 'Огры', roleKey: 'ogres', count: pop.byRole['ogres'] || 0, profile: FAE_TREASURE.troll.ogre, firstPresence: state.firstPresence, note: 'Отдельная проверка 11–12 (2к6) для каждого огра' })] };
            return state.treasure;
        }
        if (cls.treasure === 'special:trau') {
            state.treasure = { status: 'aggregate', final: true, entries: [lairTreasureEntry('trau-gems', 'individual', { owner: 'Трау', roleKey: 'trau', count: pop.byRole['trau'] || 0, profile: FAE_TREASURE.troll.trau, firstPresence: state.firstPresence, note: 'Отдельная проверка 11–12 (2к6) для каждого трау' })] };
            return state.treasure;
        }
        if (cls.treasure === 'special:cyclops') {
            var cycCaches = [rollCache({ state: state.artifactState }, rng), rollCache({ state: state.artifactState }, rng)];
            state.treasure = { status: 'resolved', final: true, entries: cycCaches.map(function (cache, i) { return { id: 'cyclops-cache-' + (i + 1), category: 'stored', cache: cache, source: 'Приложение I. Циклоп. Сокровища' }; }).concat([{ id: 'cyclops-flock', category: 'separate', status: 'aggregate', count: pop.byRole['sheep'] || 0, valueSilverEach: 3, note: 'Овцы по 3 серебряных' }]) };
            return state.treasure;
        }
        if (cls.treasure === 'special:lycanthrope') {
            state.treasure = { status: 'aggregate', final: true, entries: [lairTreasureEntry('lycanthrope-money', 'stored', { owner: 'Ликантропы', roleKey: 'lycanthropes', count: pop.byRole['lycanthropes'] || 0, profile: { coins: [{ metal: 'bronze', min: 10, max: 100 }] }, note: 'В логове по 10–100 бронзовых на каждого оборотня' })] };
            return state.treasure;
        }
        if (cls.treasure === 'special:naga') {
            var nagasSpecial = pop.byRole['nagas'] || 0;
            var nagaSpecialHoards = [];
            for (var ns = 0; ns < nagasSpecial; ns++) nagaSpecialHoards.push(nagaHoard({ state: state.artifactState }, rng));
            state.treasure = { status: 'resolved', final: true, entries: [
                { id: 'naga-gems', category: 'individual', gems: (state.popInfo && state.popInfo.gems) || pop.roles.map(function (r) { return r.gem; }).filter(Boolean), note: 'Самоцвет во лбу каждой наги отдельно от кладов' }
            ].concat(nagaSpecialHoards.map(function (h, i) { return { id: 'naga-hoard-' + (i + 1), category: 'stored', hoard: h, source: 'Приложение I. Нага. Дворец' }; })) };
            return state.treasure;
        }
        if (cls.treasure === 'elf-castle' || cls.treasure === 'fairy-castle') {
            var suppliedRolls = values.treasuryRolls !== undefined ? values.treasuryRolls : state.treasuryRolls;
            if (suppliedRolls === undefined || suppliedRolls === null) {
                state.treasure = { status: 'needs-decision', final: false, entries: [], missing: [{ id: 'treasuryRolls', label: 'Число бросков казны эльфийского замка', kind: 'count', min: 0, max: null }], note: 'Книга не задаёт число бросков; известное число должен дать Рефери' };
                return state.treasure;
            }
            var multiplier = cls.treasure === 'fairy-castle' ? 2 : 1;
            var totalRolls = wholeCount(suppliedRolls, 'Броски казны') * multiplier;
            var treasuryCaches = [];
            for (var tc = 0; tc < totalRolls; tc++) treasuryCaches.push(rollCache({ state: state.artifactState }, rng));
            state.treasure = { status: 'resolved', final: true, entries: treasuryCaches.map(function (cache, i) { return { id: 'treasury-' + (i + 1), category: 'communal', cache: cache, source: 'Приложение III. Что лежит в логове' }; }), baseRolls: suppliedRolls, multiplier: multiplier, note: cls.treasure === 'fairy-castle' ? 'Для замка фей — вдвое больше бросков, чем для эльфийского замка того же размера' : null };
            return state.treasure;
        }
        if (cls.treasure === 'referee') {
            state.treasure = { status: 'referee', final: true, entries: [], note: 'Книга не задаёт числовую добычу; Рефери' };
            return state.treasure;
        }
        state.treasure = { status: 'none', final: true, entries: [], note: 'Сокровища статьёй не заданы' };
        return state.treasure;
    }

    function lairFinish(state, decisions, rng) {
        if (!state || state.version !== VERSION) throw new Error('Нужно состояние логова версии ' + VERSION);
        var previousValues = state.values || {};
        var values = lairMergeDecisions(state, decisions);
        var check = lairValidateDecisions(state, values, decisions);
        if (check.errors.length) return Object.assign(lairPending(state, check.missing, { issues: check.errors }), { status: 'invalid' });
        var declared = {};
        (state.decisions || []).forEach(function (d) { declared[d.id] = true; });
        var changed = Object.keys(values).filter(function (k) {
            return declared[k] && previousValues[k] !== undefined && JSON.stringify(previousValues[k]) !== JSON.stringify(values[k]);
        });
        if (state.status === 'ready' && changed.length) {
            return {
                status: 'locked',
                articleId: state.articleId,
                name: state.name,
                changed: changed,
                note: 'Готовое логово не пересобирается; для изменения численности используйте correctPopulation'
            };
        }
        if (check.missing.length) {
            state.values = values;
            return lairPending(state, check.missing, { issues: [] });
        }
        var popRes = lairResolvePopulation(state, values, rng || createRollSource([]));
        if (popRes.status !== 'ready') {
            return lairPending(state, popRes.missing || check.missing, { issues: (popRes.issues || []).concat(check.errors) });
        }
        var structureState = Object.assign({}, state, { population: popRes.population, guardDetails: popRes.guardDetails || state.guardDetails });
        if (!state.structure) {
            try {
                structureState.structure = lairBuildStructure(state.articleId, structureState, values, rng || createRollSource([]));
            } catch (error) {
                if (error.code !== 'guard-allocation-conflict') throw error;
                return Object.assign(lairPending(state, state.decisions, { issues: error.conflicts }), {
                    status: 'conflict', conflicts: error.conflicts, note: error.message
                });
            }
            state.structure = structureState.structure;
            state.generated.structure = true;
            if (state.structure.guardShortages && state.structure.guardShortages.length) state.issues = state.issues.concat(state.structure.guardShortages);
        }
        state.population = structureState.population;
        if (popRes.guardDetails) state.guardDetails = popRes.guardDetails;
        if (state.popInfo && state.popInfo.party) {
            state.popInfo.party = null;
            state.popInfo.needsBuild = false;
        }
        if (!state.magic) {
            state.magic = lairBuildMagic(state, values, rng || createRollSource([]));
            state.generated.magic = true;
        }
        if (!state.treasure && !state.deferTreasure) {
            state.treasure = lairBuildTreasure(state, values, rng || createRollSource([])) || { status: 'none', final: true, entries: [] };
            state.generated.treasure = state.treasure.status !== 'needs-decision';
        }
        state.values = values;
        if (state.removedTreasure && state.treasure) state.treasure.removed = state.removedTreasure;
        state.reinforcements = (state.population.unassigned || []).filter(function (u) { return u.includedInTotal !== false; }).map(function (u) { return { roleKey: u.roleKey, label: u.label, count: u.count }; });
        state.status = 'ready';
        if (state.treasure && state.treasure.status === 'needs-decision') {
            state.generated.treasure = false;
            state.unresolved = (state.unresolved || []).concat([{ code: 'treasure-unresolved', message: state.treasure.note || 'Добыча требует решения Рефери' }]);
        }
        state.type = state.lairType ? lairType(state.lairType) : null;
        state.source = REGISTRY[state.articleId] ? REGISTRY[state.articleId].source : state.source;
        return state;
    }

    function lairCreate(articleId, opts, rng) {
        var state = lairStart(articleId, opts, rng);
        return lairFinish(state, (opts && opts.decisions) || {}, rng);
    }

    function lairEncounterHasExplicitPopulation(generation) {
        if (!generation) return false;
        if (Array.isArray(generation) || lairHasLedger(generation) || Array.isArray(generation.roles)) return true;
        var source = lairPopulationSource(generation);
        return Boolean(source && source !== generation);
    }

    function lairEncounterNativePopulation(articleId, generation) {
        if (!generation) return false;
        var party = generation.party || generation;
        if (!party) return false;
        var base;
        try { base = lairBaseId(articleId); } catch (error) { return false; }
        if (party.people !== base) return false;
        if (base === 'goblin' || base === 'dark-elf') return party.kind === 'lair';
        if (base === 'dwarf') return party.kind === 'tribe';
        if (base === 'troll') {
            var source = String(party.source || generation.source || '');
            return party.kind === 'lair' || /Логово/.test(source) || Boolean(party.options && party.options.location === 'lair');
        }
        return false;
    }

    function lairEncounterInLair(encounter, generation) {
        if (encounter?.context?.lair === true) return true;
        if (encounter && encounter.input) {
            if (encounter.input.location === 'lair' || encounter.input.inLair === true) return true;
            if (encounter.input.context && encounter.input.context.lair === true) return true;
        }
        if (generation) {
            if (generation.location === 'lair') return true;
            if (generation.result && generation.result.location === 'lair') return true;
        }
        return false;
    }

    // У встречи может быть итоговый статус «Рефери» даже при готовом отряде.
    // Здесь важно, завершено ли определение самого состава.
    function partyNeedsDecision(generation) {
        return generation?.status === 'referee' || generation?.status === 'needs-decision';
    }

    function lairFromEncounter(encounter, opts) {
        opts = opts || {};
        if (!encounter) throw new Error('Нужна сгенерированная встреча');
        var generation = encounter.generation || encounter;
        if (partyNeedsDecision(generation)) throw new Error('Сначала уточните состав отряда.');
        var articleId = opts.articleId || encounter.articleId || generation.articleId || generation.people || generation.creatureId || generation.id;
        if (!articleId) throw new Error('Встреча не указывает статью');
        var previous = encounter.lair && (encounter.lair.state || encounter.lair);
        if (previous && previous.kind === 'lair' && previous.articleId === articleId && opts.population === undefined) {
            return lairDeserialize(lairSerialize(previous));
        }
        var copy = Object.assign({}, opts, { mode: opts.mode || 'visit' });
        delete copy.rng;
        delete copy.encounter;
        // Встреча дварфов в логове уже дала конкретный отряд: не заменяем его новым племенем.
        const dwarfInLair = articleId === 'dwarf' && lairEncounterInLair(encounter, generation) &&
            generation.party && generation.party.people === 'dwarf';
        if (opts.population === undefined &&
            (lairEncounterNativePopulation(articleId, generation) || dwarfInLair ||
             lairEncounterInLair(encounter, generation) && lairEncounterHasExplicitPopulation(generation))) {
            copy.population = generation;
        }
        if (opts.population === undefined && copy.population === undefined && opts.populationNumber === undefined &&
            lairEncounterInLair(encounter, generation) && Number.isSafeInteger(generation.total) && generation.total > 0) {
            copy.populationNumber = generation.total;
        }
        var rng = opts.rng || createRollSource([]);
        if (lairEncounterInLair(encounter,generation) && opts.population === undefined) {
            if (generation.home) copy.encounterPopulation = generation.home;
            if (articleId === 'ifrit' && generation.result) {
                copy.trapped = generation.result.trapped;
                copy.trapMultiplier = generation.result.multiplier;
            }
            if (articleId === 'trau') copy.count = generation.total;
            if (articleId === 'griffin') copy.griffin = generation.result;
        }
        // Семейная встреча (или семья, собранная по известной численности)
        // уже определила кладку или выводок этого гнезда.
        if (articleId === 'roc' && generation.result?.adults &&
            (generation.result.roll>=8 || generation.result.fromTotal || lairEncounterInLair(encounter,generation)))
            copy.roc = lairClone(generation.result);
        if (articleId === 'naga' && generation.result?.palace) copy.naga = generation.result.palaceNaga;
        if (lairEncounterInLair(encounter, generation) && encounter.treasure?.entries)
            copy.treasure = lairClone(encounter.treasure);
        var state = lairStart(articleId, copy, rng);
        if (lairEncounterInLair(encounter, generation)) state.firstPresence = generation.result?.treasureRoll;
        if (state.status === 'not-applicable') return state;
        state.encounterLinked = true;
        if (opts.treasure !== undefined) state.treasure = state.knownTreasure = lairClone(opts.treasure);
        if (copy.population !== undefined) state.generated.population = false;
        return state;
    }

    function lairFromPopulation(articleId, population, opts) {
        var copy = Object.assign({}, opts || {}, { population: population, mode: (opts && opts.mode) || 'prepare' });
        return lairStart(articleId, copy, createRollSource([]));
    }

    function lairCorrectPopulation(lair, corrections) {
        if (!lair || lair.kind !== 'lair' || !lair.population) throw new Error('Нужно готовое логово с населением');
        var out = lairClone(lair);
        var list = Array.isArray(corrections) ? corrections : Object.keys(corrections || {}).map(function (key) {
            return { roleKey: key, count: corrections[key] };
        });
        list.forEach(function (c) {
            var role = out.population.roles.filter(function (r) { return r.key === (c.roleKey || c.key); })[0];
            if (!role) throw new Error('Неизвестная роль: ' + (c.roleKey || c.key));
            role.count = wholeCount(c.count, role.label);
        });
        // Assignments and absences are accepted facts, not derived allocations.
        lairRefreshPopulation(out.population);
        var recalculated = [];
        var conflicts = [];
        var structure = out.structure;
        function conflict(field, current, proposed, message) {
            conflicts.push({ code: 'population-structure-conflict', field: field, current: current, proposed: proposed, message: message });
        }
        if (structure && (structure.kind === 'goblin-cave-complex' || structure.kind === 'dark-elf-cave-complex')) {
            var total = out.population.total;
            if (structure.kind === 'goblin-cave-complex') {
                total = out.population.roles.filter(function (r) { return r.creatureId === 'goblin' && r.key !== 'king' && r.key !== 'goblins'; }).reduce(function (s, r) { return s + r.count; }, 0);
                if (!total) total = (out.population.byRole.unarmored || 0) + (out.population.byRole.armored || 0);
            }
            var chambers = Math.floor(total / 30);
            var tunnels = Math.round(total * 0.6 * 10) / 10;
            var elements = structure.elements || [];
            var recordedChambers = Math.max(structure.chambers || 0, elements.filter(function (e) { return e.kind === 'chamber'; }).length);
            if (chambers < recordedChambers) conflict('structure.chambers', recordedChambers, chambers, 'Исправление удалило бы существующие помещения');
            var knownWalls = elements.reduce(function (sum, e) { return sum + (typeof e.longestWallM === 'number' ? e.longestWallM : 0); }, 0);
            if (knownWalls > tunnels) conflict('structure.wallLimitM', knownWalls, tunnels, 'Известные стены превышают новую длину тоннелей');
            structure.populationBasis = total;
            structure.tunnelLengthM = tunnels;
            structure.wallLimitM = tunnels;
            structure.chambers = chambers;
            // Append missing rooms only; existing IDs, dimensions, notes and references survive.
            for (var c = recordedChambers; c < chambers; c++) {
                var index = c + 1;
                while (elements.some(function (e) { return e.id === 'chamber-' + index; })) index++;
                elements.push({ id: 'chamber-' + index, kind: 'chamber', label: 'Помещение ' + index, wallLength: { status: 'referee' } });
            }
            structure.elements = elements;
            recalculated.push('structure.populationBasis', 'structure.tunnelLengthM', 'structure.wallLimitM', 'structure.chambers');
            if (chambers > recordedChambers) recalculated.push('structure.elements');
        } else if (structure && (structure.kind === 'dwarf-cave-complex' || structure.kind === 'troll-cave-complex')) {
            var dwarf = structure.kind === 'dwarf-cave-complex';
            var count = out.population.roles.filter(function (r) { return dwarf ? r.creatureId === 'dwarf' : ['troll', 'troll-lord', 'troll-king'].indexOf(r.creatureId) >= 0; }).reduce(function (s, r) { return s + r.count; }, 0);
            var levels = Math.ceil(count / (dwarf ? 100 : 300));
            var recordedLevels = Math.max(structure.levelCount || 0, Array.isArray(structure.levels) ? structure.levels.length : (structure.levels || 0));
            if (levels < recordedLevels) conflict('structure.levelCount', recordedLevels, levels, 'Исправление удалило бы существующие уровни');
            (structure.sideEntranceLevels || []).concat(structure.communalCaves || [], structure.throneRoom ? [structure.throneRoom] : []).forEach(function (place) {
                if (typeof place.level === 'number' && place.level > levels) conflict('structure.level', place.level, levels, 'Известное место или боковой вход относится к прежнему уровню');
            });
            structure.populationBasis = count;
            structure.levelCount = levels;
            if (dwarf) {
                for (var dl = recordedLevels + 1; dl <= levels; dl++) {
                    structure.levels.push({ index: dl, role: dl === 1 ? 'upper' : 'lower', chambers: structure.chambersPerLevel, chamberCapacity: [1, 10], throneRoom: dl === 1, mainPassages: dl === 1, dwellings: dl > 1, mines: dl > 1 });
                }
            } else structure.levels = levels;
            recalculated.push('structure.populationBasis', 'structure.levelCount', 'structure.levels');
        }
        // Recorded doors and their Rune checks cannot disappear with a revised role count.
        var previousDoors = lairDoorElements(lair);
        var nextDoors = lairDoorElements(out).map(function (door) { return door.id; });
        previousDoors.forEach(function (door) {
            if (nextDoors.indexOf(door.id) < 0 && ((lair.checks && lair.checks['door:' + door.id]) || (lair.magic && lair.magic.patterns || []).some(function (p) { return p.focus === door.id || p.entranceId === door.id; }))) {
                conflict('magic.door', door.id, null, 'Известная дверь с охранной Руной требует согласования');
            }
        });
        var masterRoles = out.baseId === 'dwarf' ? { 'rune-master': ['rune-masters'], 'rune-lord': ['rune-lords'], king: ['king'] } :
            (out.baseId === 'troll' ? { lord: ['troll-lords', 'troll-lord-magi'], king: ['troll-king'] } : {});
        Object.keys(masterRoles).forEach(function (role) {
            var recorded = (out.magic && out.magic.masters || []).filter(function (m) { return m.role === role; }).length;
            var available = masterRoles[role].reduce(function (sum, key) { return sum + (out.population.byRole[key] || 0); }, 0);
            if (recorded > available) conflict('magic.masters.' + role, recorded, available, 'Известных хранителей Рун больше исправленной численности');
        });
        if (conflicts.length) return {
            status: 'conflict', lair: lairClone(lair), conflicts: conflicts,
            note: 'Конфликт исправления населения: требуется согласование Рефери. Существующие факты сохранены.',
            recalculated: [], invalidated: []
        };
        out.reinforcements = out.population.unassigned.filter(function (u) { return u.includedInTotal !== false; }).map(function (u) { return { roleKey: u.roleKey, label: u.label, count: u.count }; });
        out.recalculated = (out.recalculated || []).concat(recalculated);
        return { status: 'updated', lair: out, recalculated: recalculated, invalidated: [] };
    }

    function lairSetSideEntranceLevel(lair, sideId, level) {
        if (!lair || lair.kind !== 'lair' || !lair.structure) throw new Error('Нужно готовое логово');
        var entries = lair.structure.sideEntranceLevels;
        if (!Array.isArray(entries)) throw new Error('У логова нет боковых входов');
        var entry = entries.filter(function (e) { return e.sideId === sideId; })[0];
        if (!entry) throw new Error('Неизвестный боковой вход: ' + sideId);
        var count = lair.structure.levelCount;
        if (level === null || level === undefined) {
            entry.level = { status: 'referee', note: 'Точное распределение уровней книгой не задано' };
            return lair;
        }
        if (!isWholeNumber(level) || level < 1 || (count && level > count)) {
            throw new Error('Уровень бокового входа должен быть целым 1–' + (count || '…'));
        }
        entry.level = level;
        return lair;
    }

    function lairSerialize(lair) {
        return JSON.stringify(lair);
    }

    function lairDeserialize(json) {
        var out = JSON.parse(json);
        if (out.version !== VERSION) throw new Error('Неподдерживаемая версия логова: ' + out.version);
        // Campaign references are resolved by PSIUCampaign; standalone saves own the ledger here.
        if (out.population && !out.population.$entity) out.population = lairPopulation(out.population);
        return out;
    }

    // <<< II.4C LAIRS >>>

    // >>> II.5 TRAVEL & ENCOUNTER ORCHESTRATION >>>
    // «Исследование Дикой Местности», «Встречи», «Нагрузка», «Усталость».
    // Только чистые расчёты и сериализуемое состояние; DOM и карта не затрагиваются.

    var HEX_KM = 10;

    function ii5Number(value, label, allowZero) {
        if (typeof value !== 'number' || !isFinite(value)) throw new Error((label || 'Значение') + ' должно быть числом: ' + value);
        if (value < 0 || (!allowZero && value === 0)) throw new Error((label || 'Значение') + ' вне допустимого диапазона: ' + value);
        return value;
    }

    function ii5Whole(value, label, allowZero) {
        if (!isWholeNumber(value)) throw new Error((label || 'Значение') + ' должно быть целым: ' + value);
        if (value < 0 || (!allowZero && value === 0)) throw new Error((label || 'Значение') + ' вне допустимого диапазона: ' + value);
        return value;
    }

    function ii5Distance(value, label) {
        if (value === Infinity) return Infinity;
        return ii5Number(value, label, true);
    }

    function ii5Clone(value) {
        return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    }

    function ii5Lower(value) {
        return String(value === undefined || value === null ? '' : value).toLowerCase();
    }

    function ii5Find(list, value, label) {
        if (value === undefined || value === null) return null;
        var key = ii5Lower(value);
        for (var i = 0; i < list.length; i++) {
            var item = list[i];
            if (item.id === value || ii5Lower(item.id) === key || ii5Lower(item.name) === key) return item;
            if (item.aliases) {
                for (var a = 0; a < item.aliases.length; a++) {
                    if (ii5Lower(item.aliases[a]) === key) return item;
                }
            }
        }
        throw new Error('Неизвестное значение ' + (label || '') + ': ' + value);
    }

    // ---------- travel ----------

    var TRAVEL_METHODS = [
        { id: 'foot', name: 'Пешком', speed: 2, aliases: ['пешком', 'foot', 'walk'] },
        { id: 'pony', name: 'На пони или муле', speed: 3, aliases: ['пони', 'мул', 'на пони', 'на муле', 'pony', 'mule'] },
        { id: 'horse', name: 'На лошади / верблюде', speed: 4, aliases: ['лошадь', 'верблюд', 'на лошади', 'на верблюде', 'horse', 'camel'] },
        { id: 'elephant', name: 'На слоне', speed: 2, aliases: ['слон', 'на слоне', 'elephant'] },
        { id: 'cart', name: 'Телега / повозка', speed: 3, aliases: ['телега', 'повозка', 'cart', 'wagon'] },
        { id: 'boat-down', name: 'Лодка по реке', speed: 4, aliases: ['лодка по реке', 'лодка по течению', 'boat-down', 'boatdown'] },
        { id: 'boat-up', name: 'Лодка против течения', speed: 2, aliases: ['лодка против течения', 'boat-up', 'boatup'] }
    ];

    var TRAVEL_DAY = {
        travelHours: 12,
        sleepHours: 8,
        campHours: 4,
        note: 'Обычный походный день: 12 часов пути, 8 часов сна, 4 часа лагерных занятий'
    };

    var TRAVEL_ACTIVITIES = [
        { id: 'normal', name: 'Обычный переход', factor: 1, aliases: ['обычный переход', 'normal', 'march'] },
        { id: 'search', name: 'Активный поиск', factor: 0.5, aliases: ['поиск', 'активный поиск', 'search'] },
        { id: 'stealth', name: 'Скрытное передвижение', factor: 0.5, aliases: ['скрытность', 'скрытное передвижение', 'stealth'] },
        { id: 'cover', name: 'Укрытие', factor: 0, aliases: ['укрытие', 'cover', 'stationary'] }
    ];

    var TRAVEL_LOAD_STATES = [
        { id: 'normal', name: 'Обычное', factor: 1, aliases: ['обычное', 'normal', 'none'] },
        { id: 'encumbered', name: 'Обременение', factor: 0.5, aliases: ['обременение', 'encumbered'] },
        { id: 'overloaded', name: 'Перегрузка', factor: 0.25, aliases: ['перегрузка', 'overloaded'] }
    ];

    var TRAVEL_CONDITIONS = [
        { id: 'rested', name: 'Отдохнувший', factor: 1, aliases: ['отдохнувший', 'rested', 'normal'] },
        { id: 'fatigued', name: 'Утомлённый', factor: 0.5, aliases: ['утомлённый', 'утомленный', 'fatigued', 'tired'] },
        { id: 'exhausted', name: 'Изнурённый', factor: 0.25, aliases: ['изнурённый', 'изнуренный', 'exhausted'] }
    ];

    var TRAVEL_TERRAIN = {
        open: { id: 'open', name: 'Открытая', movement: 'normal', encounter: 'open' },
        desert: { id: 'desert', name: 'Пустыня', movement: 'normal', encounter: 'open' },
        broken: { id: 'broken', name: 'Пересечённая', movement: 'normal', encounter: 'broken' },
        forest: { id: 'forest', name: 'Лес', movement: 'normal', encounter: 'broken', aliases: ['лес', 'лесистые холмы', 'woodedHills'] },
        woodedHills: { id: 'woodedHills', name: 'Лесистые холмы', movement: 'normal', encounter: 'broken' },
        hills: { id: 'hills', name: 'Холмы', movement: 'normal', encounter: 'broken' },
        coast: { id: 'coast', name: 'Побережье', movement: 'normal', encounter: 'open' },
        rivers: { id: 'rivers', name: 'Реки и озёра', movement: 'normal', encounter: 'open' },
        difficult: { id: 'difficult', name: 'Труднопроходимая', movement: 'difficult', encounter: 'difficult' },
        thickets: { id: 'thickets', name: 'Чащоба', movement: 'difficult', encounter: 'difficult', aliases: ['чащоба', 'густой лес'] },
        jungle: { id: 'jungle', name: 'Джунгли', movement: 'difficult', encounter: 'difficult', aliases: ['джунгли'] },
        mountains: { id: 'mountains', name: 'Горы', movement: 'difficult', encounter: 'difficult', aliases: ['горы'] },
        swamp: { id: 'swamp', name: 'Болото', movement: 'difficult', encounter: 'difficult', aliases: ['болото'] }
    };

    var TRAVEL_TERRAIN_LIST = Object.keys(TRAVEL_TERRAIN).map(function (id) { return TRAVEL_TERRAIN[id]; });

    function travelMethod(value) {
        var method = ii5Find(TRAVEL_METHODS, value, 'способа передвижения');
        if (!method) throw new Error('Не указан способ передвижения');
        return method;
    }

    function travelActivity(value) {
        var activity = ii5Find(TRAVEL_ACTIVITIES, value === undefined ? 'normal' : value, 'способа передвижения отряда');
        if (!activity) throw new Error('Не указан способ передвижения отряда');
        return activity;
    }

    function travelTerrain(value) {
        if (value && typeof value === 'object' && value.id && TRAVEL_TERRAIN[value.id]) return TRAVEL_TERRAIN[value.id];
        var terrain = ii5Find(TRAVEL_TERRAIN_LIST, value === undefined ? 'open' : value, 'местности');
        if (!terrain) throw new Error('Не указана местность');
        return terrain;
    }

    function travelRoad(value, opts) {
        opts = opts || {};
        if (opts.roadSuitable !== undefined) return opts.roadSuitable ? 'suitable' : 'unsuitable';
        if (value === undefined || value === null || value === false) return 'none';
        if (value === true) return 'suitable';
        if (value && typeof value === 'object') {
            if (value.suitable !== undefined) return value.suitable ? 'suitable' : 'unsuitable';
            if (value.type !== undefined) return value.type;
        }
        var key = ii5Lower(value);
        if (key === 'minor') return 'minor';
        if (key === 'suitable' || key === 'good' || key === 'пригодная' || key === 'подходящая') return 'suitable';
        if (key === 'unsuitable' || key === 'bad' || key === 'непригодная' || key === 'неподходящая') return 'unsuitable';
        if (key === 'none' || key === 'нет') return 'none';
        throw new Error('Неизвестное качество дороги: ' + value);
    }

    function travelMovementClass(terrain, road) {
        var info = travelTerrain(terrain);
        if (info.movement === 'difficult' && road === 'suitable') {
            return { class: 'normal', roadRemoved: true, terrain: info };
        }
        return { class: info.movement, roadRemoved: false, terrain: info };
    }

    function travelEncounterClass(terrain) {
        return travelTerrain(terrain).encounter;
    }

    function travelRestriction(opts) {
        opts = opts || {};
        var load = ii5Find(TRAVEL_LOAD_STATES, opts.encumbrance !== undefined ? opts.encumbrance : (opts.load !== undefined ? opts.load : 'normal'), 'степени Нагрузки');
        var condition = ii5Find(TRAVEL_CONDITIONS, opts.condition !== undefined ? opts.condition : 'rested', 'состояния');
        if (!load || !condition) throw new Error('Не удалось определить ограничение движения');
        var factor = Math.min(load.factor, condition.factor);
        var drivers = [];
        if (load.factor < 1) drivers.push({ kind: 'load', id: load.id, name: load.name, factor: load.factor });
        if (condition.factor < 1) drivers.push({ kind: 'condition', id: condition.id, name: condition.name, factor: condition.factor });
        return {
            factor: factor,
            load: load,
            condition: condition,
            drivers: drivers,
            note: drivers.length ? 'Применяется наиболее строгое ограничение; ограничения не перемножаются' : 'Ограничений нет'
        };
    }

    function travelEffectiveSpeed(opts, segment) {
        opts = opts || {};
        segment = segment || {};
        var method = segment.method ? travelMethod(segment.method) : travelMethod(opts.method);
        var base = segment.baseSpeed !== undefined ? ii5Number(segment.baseSpeed, 'Скорость отряда')
            : (opts.speeds !== undefined ? travelPartySpeed(opts)
                : (opts.baseSpeed !== undefined ? ii5Number(opts.baseSpeed, 'Скорость отряда') : method.speed));
        var driven = Boolean(segment.driven !== undefined ? segment.driven : opts.driven);
        if (driven && method.id === 'horse') base = 6;
        if (opts.slowest) base = Math.min(base, opts.slowest);
        var restrictions = travelRestriction({
            encumbrance: segment.encumbrance !== undefined ? segment.encumbrance : opts.encumbrance,
            load: segment.load !== undefined ? segment.load : opts.load,
            condition: segment.condition !== undefined ? segment.condition : opts.condition
        });
        var activity = travelActivity(segment.activity !== undefined ? segment.activity : opts.activity);
        var road = segment.road !== undefined ? travelRoad(segment.road, segment) : (opts.road !== undefined ? travelRoad(opts.road, opts) : 'none');
        var terrain = travelTerrain(segment.terrain !== undefined ? segment.terrain : (opts.terrain !== undefined ? opts.terrain : 'open'));
        var movement = travelMovementClass(terrain, road === 'minor' ? 'suitable' : road);
        const offRoad = road !== 'suitable' && road !== 'minor';
        const cart = method.id === 'cart';
        let blocked = '';
        if (opts.flood) blocked = 'Путь затоплен.';
        else if (opts.snow === 'stop') blocked = 'Переждите бурю или метель.';
        else if (terrain.id==='mountains' && (segment.mountainPass ?? opts.mountainPass ?? opts.snow==='pass') &&
            ['pass','thaw'].includes(opts.snow)) blocked = 'Перевалы закрыты.';
        else if (opts.mud === 3 && road !== 'suitable') blocked = 'Организованный марш невозможен. Проход малой группы определяет Рефери.';
        else if (cart && offRoad && opts.mud) blocked = 'В распутицу колёсный транспорт вне дорог не проходит.';
        else if (cart && offRoad && terrain.id === 'mountains') blocked = 'В горах нужна проезжая дорога.';
        else if (cart && offRoad && !opts.passage && ['forest','thickets','jungle','woodedHills'].includes(terrain.id)) blocked = 'Для повозки нужен свободный проход через лес.';
        const slow = (road !== 'suitable' && (opts.mud === 2 || opts.mud === 1 && cart)) ||
            (offRoad && opts.snow === 'snow') || ['pass','thaw'].includes(opts.snow);
        var speed = base * restrictions.factor * activity.factor;
        if (slow) speed /= 2;
        if (movement.class === 'difficult') speed /= 2;
        return {
            method: method,
            baseSpeed: base,
            driven: driven,
            restrictions: restrictions,
            activity: activity,
            road: road,
            terrain: terrain,
            blocked, slow,
            movementClass: movement.class,
            roadRemoved: movement.roadRemoved,
            speed: speed,
            factor: restrictions.factor * activity.factor
        };
    }

    function travelVehicleCheck(opts) {
        opts = opts || {};
        var method = travelMethod(opts.method);
        var vehicle = method.id === 'cart' || method.id === 'boat-down' || method.id === 'boat-up';
        if (!vehicle) return { status: 'not-applicable', safe: true, note: 'Это не телега, повозка или лодка' };
        var loadValue = opts.cargo !== undefined ? opts.cargo : opts.load;
        if (opts.capacity === undefined || loadValue === undefined) {
            return { status: 'needs-context', safe: null, note: 'Нужны вместимость и загрузка транспорта' };
        }
        var capacity = ii5Number(opts.capacity, 'Вместимость', true);
        var load = ii5Number(loadValue, 'Загрузка', true);
        return {
            status: load > capacity ? 'overloaded' : 'ok',
            safe: load <= capacity,
            capacity: capacity,
            load: load,
            excess: Math.max(0, load - capacity),
            note: load > capacity
                ? 'Телегу, повозку или лодку нельзя безопасно использовать сверх вместимости'
                : 'Загрузка в пределах вместимости'
        };
    }

    function travelPlanDay(opts) {
        opts = opts || {};
        if (opts.impassable) {
            return {
                status: 'referee', reason: 'impassable', rng: false,
                note: 'Непроходимая местность требует обхода, подготовки переправы или иного решения Рефери',
                source: 'Передвижение'
            };
        }
        var methodValue = opts.method;
        if (methodValue === undefined && opts.segments && opts.segments[0] && opts.segments[0].method !== undefined) methodValue = opts.segments[0].method;
        if (methodValue === undefined && opts.carry && opts.carry.method !== undefined) methodValue = opts.carry.method;
        var method = travelMethod(methodValue === undefined ? 'foot' : methodValue);
        var isVehicle = method.id === 'cart' || method.id === 'boat-down' || method.id === 'boat-up';
        var vehicleLoad = opts.cargo !== undefined ? opts.cargo : (isVehicle && opts.capacity !== undefined && typeof opts.load === 'number' ? opts.load : undefined);
        var restrictionLoad = opts.loadState !== undefined ? opts.loadState : opts.load;
        if (vehicleLoad !== undefined && (opts.loadState === undefined && typeof opts.load === 'number')) restrictionLoad = opts.loadState;
        var restrictions = travelRestriction({
            encumbrance: opts.encumbrance,
            load: restrictionLoad,
            condition: opts.condition
        });
        var speedOpts = vehicleLoad !== undefined ? Object.assign({}, opts, { load: opts.loadState, cargo: vehicleLoad }) : opts;
        var defaultActivity = travelActivity(opts.activity);
        var dayFraction = opts.dayFraction !== undefined ? ii5Number(opts.dayFraction, 'Доля походного дня', true) : 1;
        if (opts.spentFraction !== undefined) {
            var spent = ii5Number(opts.spentFraction, 'Израсходованная доля дня', true);
            if (spent > 1) throw new Error('Израсходованная доля дня не может превышать 1');
            dayFraction = 1 - spent;
        }
        if (dayFraction > 1) throw new Error('Доля походного дня не может превышать 1');
        if ((opts.capacity !== undefined || opts.load !== undefined) && (method.id === 'cart' || method.id === 'boat-down' || method.id === 'boat-up')) {
            var check = travelVehicleCheck(opts);
            if (check.status === 'overloaded') {
                return { status: 'invalid', reason: 'vehicle-overloaded', vehicle: check, rng: false, note: 'Перегруженный транспорт не начинает переход' };
            }
        }
        var segments = [];
        if (opts.carry) segments.push(opts.carry);
        if (opts.segments) {
            if (!Array.isArray(opts.segments)) throw new Error('segments должен быть массивом');
            opts.segments.forEach(function (s) { segments.push(s); });
        } else if (opts.terrain !== undefined || opts.distance !== undefined) {
            segments.push({
                terrain: opts.terrain,
                road: opts.road,
                activity: opts.activity,
                distance: opts.distance === undefined ? Infinity : opts.distance
            });
        } else if (!opts.carry) {
            segments.push({ terrain: opts.terrain || 'open', distance: Infinity });
        }

        var remainingDay = dayFraction;
        var travelled = 0;
        var results = [];
        var pending = null;
        var stopped = null;
        for (var i = 0; i < segments.length; i++) {
            var segment = segments[i];
            if (!segment || typeof segment !== 'object') throw new Error('Сегмент перехода должен быть объектом');
            if (segment.impassable) {
                return {
                    status: 'referee', reason: 'impassable', rng: false,
                    travelled: travelled, segments: results, pending: null,
                    note: 'Непроходимый участок требует обхода, подготовки переправы или иного решения Рефери',
                    source: 'Передвижение'
                };
            }
            var distance = segment.distance !== undefined ? ii5Distance(segment.distance, 'Дальность сегмента') : 1;
            if (segment.remainingHexes !== undefined && segment.distance === undefined) distance = ii5Distance(segment.remainingHexes, 'Остаток сегмента');
            var speedInfo = travelEffectiveSpeed(speedOpts, segment);
            if (speedInfo.blocked) return {status:'referee', note:speedInfo.blocked, travelled, segments:results};
            var effectiveSpeed = speedInfo.speed;
            var infiniteDistance = distance === Infinity;
            var result = {
                index: i + 1,
                terrain: speedInfo.terrain.id,
                terrainName: speedInfo.terrain.name,
                encounterClass: speedInfo.terrain.encounter,
                weatherSlow: speedInfo.slow,
                movementClass: speedInfo.movementClass,
                road: speedInfo.road,
                roadRemoved: speedInfo.roadRemoved,
                activity: speedInfo.activity.id,
                activityName: speedInfo.activity.name,
                method: speedInfo.method.id,
                baseSpeed: speedInfo.baseSpeed,
                speed: effectiveSpeed,
                distance: infiniteDistance ? null : distance,
                completed: 0,
                remaining: infiniteDistance ? 0 : distance,
                dayCost: null
            };
            if (speedInfo.activity.factor === 0) {
                result.remaining = infiniteDistance ? 0 : distance;
                results.push(result);
                stopped = 'cover';
                break;
            }
            if (effectiveSpeed <= 0) throw new Error('Скорость перехода должна быть положительной');
            var costPerHex = 1 / effectiveSpeed;
            var affordable = remainingDay / costPerHex;
            var done = infiniteDistance ? affordable : Math.min(distance, affordable);
            result.completed = done;
            result.remaining = infiniteDistance ? 0 : distance - done;
            result.dayCost = done * costPerHex;
            remainingDay -= result.dayCost;
            travelled += done;
            results.push(result);
            if (!infiniteDistance && result.remaining > 1e-9) {
                pending = {
                    method: speedInfo.method.id,
                    activity: speedInfo.activity.id,
                    terrain: speedInfo.terrain.id,
                    road: speedInfo.road,
                    remainingHexes: result.remaining,
                    baseSpeed: speedInfo.baseSpeed,
                    completedInSegment: done,
                    remainingSegments: ii5Clone(segments.slice(i + 1))
                };
                break;
            }
        }
        return {
            status: stopped === 'cover' ? 'stationary' : (pending ? 'partial' : 'complete'),
            method: method.id,
            methodName: method.name,
            baseSpeed: opts.baseSpeed !== undefined ? opts.baseSpeed : (opts.speeds !== undefined ? travelPartySpeed(opts) : (opts.driven && method.id === 'horse' ? 6 : method.speed)),
            restrictions: restrictions,
            dayFraction: dayFraction,
            dayFractionUsed: dayFraction - remainingDay,
            remainingDayFraction: remainingDay,
            effectiveSpeed: results.length ? results[0].speed : 0,
            travelled: travelled,
            segments: results,
            pending: pending,
            stopped: stopped,
            rng: false,
            note: pending ? 'Незавершённый переход продолжается на следующий день; дробная доля гекса сохраняется' : null
        };
    }

    function travelContinueDay(state, opts) {
        if (!state || state.status !== 'partial' || !state.pending) throw new Error('Нужен незавершённый переход');
        var next = Object.assign({}, opts || {});
        next.carry = state.pending;
        if (next.segments === undefined && state.pending.remainingSegments && state.pending.remainingSegments.length) {
            next.segments = state.pending.remainingSegments;
        }
        return travelPlanDay(next);
    }

    function travelDrivenHorses(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var horses = opts.horses !== undefined ? opts.horses : (opts.count !== undefined ? opts.count : 0);
        ii5Whole(horses, 'Число загнанных лошадей', true);
        var rolls = [];
        var deaths = 0;
        for (var i = 0; i < horses; i++) {
            var face = rng.d6('загнанная лошадь ' + (i + 1));
            var dead = face <= 2;
            if (dead) deaths++;
            rolls.push({ horse: i + 1, face: face, dead: dead });
        }
        var survivors = horses - deaths;
        return {
            status: 'resolved',
            baseSpeed: 6,
            horses: horses,
            rolls: rolls,
            deaths: deaths,
            survivors: survivors,
            unsuitableForRiding: survivors > 0,
            note: survivors > 0 ? 'Выжившие загнанные лошади к концу путешествия непригодны для дальнейшей езды' : 'Все загнанные лошади погибли',
            source: 'Передвижение. Загнанные лошади'
        };
    }

    function travelPartySpeed(opts) {
        opts = opts || {};
        if (opts.baseSpeed !== undefined) return ii5Number(opts.baseSpeed, 'Скорость отряда');
        if (Array.isArray(opts.speeds) && opts.speeds.length) {
            return opts.speeds.reduce(function (min, speed) {
                var value = ii5Number(speed, 'Скорость участника');
                return value < min ? value : min;
            }, Infinity);
        }
        return travelMethod(opts.method).speed;
    }

    var travel = {
        methods: TRAVEL_METHODS,
        day: TRAVEL_DAY,
        activities: TRAVEL_ACTIVITIES,
        loadStates: TRAVEL_LOAD_STATES,
        conditions: TRAVEL_CONDITIONS,
        terrains: TRAVEL_TERRAIN,
        method: travelMethod,
        activity: travelActivity,
        terrain: travelTerrain,
        road: travelRoad,
        roadCheck: travelRoad,
        partySpeed: travelPartySpeed,
        movementClass: travelMovementClass,
        encounterClass: travelEncounterClass,
        restriction: travelRestriction,
        effectiveSpeed: travelEffectiveSpeed,
        vehicleCheck: travelVehicleCheck,
        planDay: travelPlanDay,
        plan: travelPlanDay,
        continueDay: travelContinueDay,
        drivenHorses: travelDrivenHorses,
        hexKm: HEX_KM
    };

    // ---------- navigation ----------

    var NAV_DIRECTIONS = [
        { id: 'north', name: 'Север', index: 0 },
        { id: 'north-east', name: 'Северо-Восток', index: 1, aliases: ['северо-восток', 'ne'] },
        { id: 'south-east', name: 'Юго-Восток', index: 2, aliases: ['юго-восток', 'se'] },
        { id: 'south', name: 'Юг', index: 3 },
        { id: 'south-west', name: 'Юго-Запад', index: 4, aliases: ['юго-запад', 'sw'] },
        { id: 'north-west', name: 'Северо-Запад', index: 5, aliases: ['северо-запад', 'nw'] }
    ];

    function navDirection(value) {
        if (typeof value === 'number') {
            if (!isWholeNumber(value) || value < 0 || value > 5) throw new Error('Номер направления должен быть 0–5: ' + value);
            return NAV_DIRECTIONS[value];
        }
        var direction = ii5Find(NAV_DIRECTIONS, value, 'направления');
        if (!direction) throw new Error('Не указано направление');
        return direction;
    }

    function navOtherDirections(intended) {
        return NAV_DIRECTIONS.filter(function (d) { return d.id !== intended.id; });
    }

    function navTerrain(value) {
        var key = ii5Lower(value === undefined ? 'open' : value);
        if (key === 'desert' || key === 'пустыня') return { id: 'desert', threshold: 3 };
        if (key === 'swamp' || key === 'болото') return { id: 'swamp', threshold: 3 };
        travelTerrain(value);
        return { id: travelTerrain(value).id, threshold: 2 };
    }

    function navigationRandomDirection(rng) {
        rng = rng || createRollSource([]);
        var face = rng.d6('случайное направление');
        return Object.assign({ face: face }, NAV_DIRECTIONS[face - 1]);
    }

    function navigationWithinHex(rng) {
        rng = rng || createRollSource([]);
        var direction = NAV_DIRECTIONS[rng.d6('край гекса') - 1];
        var sixths = rng.d6('шестые гекса');
        return {
            direction: direction,
            sixths: sixths,
            km: sixths * HEX_KM / 6,
            oppositeEdge: sixths === 6,
            source: 'Размещение внутри гекса: край + к6 шестых; 6 — противоположный край'
        };
    }

    function navigationCheck(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var intended = opts.intended !== undefined ? navDirection(opts.intended) : null;
        var exemptions = [];
        if (opts.road) exemptions.push('road');
        if (opts.river) exemptions.push('river');
        if (opts.familiar) exemptions.push('familiar');
        if (opts.landmarks) exemptions.push('landmarks');
        if (exemptions.length) {
            return {
                status: 'exempt',
                check: false,
                lost: false,
                intended: intended,
                actualDirection: intended,
                exemptions: exemptions,
                referee: { actualDirection: intended, wrong: false },
                player: { lost: false, message: 'Проверка не требуется: путь обеспечен дорогой, рекой, знакомой местностью или ориентиром' },
                rng: false,
                source: 'Ход'
            };
        }
        if (opts.mistake) {
            var mistake = ii5Clone(opts.mistake);
            if (!mistake.actualDirection) throw new Error('В сохранённой ошибке нет направления');
            if (mistake.discovered) {
                mistake.discovered = true;
                return {
                    status: 'discovered',
                    check: false,
                    lost: true,
                    discovered: true,
                    intended: mistake.intended || intended,
                    actualDirection: mistake.actualDirection,
                    referee: mistake,
                    player: { lost: true, message: 'Отряд обнаружил, что сбился с пути; точное местоположение не раскрывается' },
                    rng: false,
                    source: 'Ход'
                };
            }
            return {
                status: 'lost',
                check: false,
                lost: true,
                discovered: false,
                intended: mistake.intended || intended,
                actualDirection: mistake.actualDirection,
                threshold: mistake.threshold,
                referee: mistake,
                player: { lost: true, message: 'Отряд сбился с пути; направление ошибки не раскрывается' },
                rng: false,
                source: 'Ход'
            };
        }
        if (!intended) {
            return {
                status: 'needs-context',
                check: false,
                lost: null,
                needs: ['intended'],
                referee: null,
                player: null,
                rng: false,
                source: 'Ход'
            };
        }
        var terrain = navTerrain(opts.terrain);
        var face;
        if (opts.roll !== undefined) {
            assertFace(opts.roll, 6);
            face = opts.roll;
        } else {
            face = rng.d6('проверка потери пути');
        }
        var lost = face <= terrain.threshold;
        var actual = intended;
        if (lost) {
            var chosen = chooseUniform(navOtherDirections(intended), rng, 'направление ошибки');
            actual = chosen;
        }
        var referee = {
            intended: intended,
            actualDirection: actual,
            wrong: lost,
            threshold: terrain.threshold,
            roll: face,
            terrain: terrain.id,
            discovered: false
        };
        return {
            status: lost ? 'lost' : 'clear',
            check: true,
            lost: lost,
            discovered: false,
            threshold: terrain.threshold,
            roll: face,
            terrain: terrain.id,
            intended: intended,
            actualDirection: actual,
            referee: referee,
            player: {
                lost: lost,
                message: lost
                    ? 'Отряд сбился с пути; Рефери сообщит об этом в конце дня, не раскрывая точного местоположения'
                    : 'Отряд идёт в нужном направлении'
            },
            rng: true,
            source: 'Ход'
        };
    }

    function navigationDiscover(state) {
        if (!state || !state.referee || !state.referee.wrong) return ii5Clone(state);
        var out = ii5Clone(state);
        out.status = 'discovered';
        out.discovered = true;
        out.referee.discovered = true;
        out.player = { lost: true, message: 'Отряд обнаружил, что сбился с пути; точное местоположение не раскрывается' };
        out.rng = false;
        return out;
    }

    var navigation = {
        directions: NAV_DIRECTIONS,
        direction: navDirection,
        others: navOtherDirections,
        terrain: navTerrain,
        check: navigationCheck,
        discover: navigationDiscover,
        randomDirection: navigationRandomDirection,
        withinHex: navigationWithinHex,
        hexKm: HEX_KM
    };
    // ---------- detection ----------

    var DETECTION_BRACKETS = [
        { min: 1, max: 5, threshold: 10, modifier: -1, label: '1–5' },
        { min: 6, max: 15, threshold: 9, modifier: 0, label: '6–15' },
        { min: 16, max: 30, threshold: 8, modifier: 1, label: '16–30' },
        { min: 31, max: 60, threshold: 7, modifier: 2, label: '31–60' },
        { min: 61, max: 100, threshold: 6, modifier: 3, label: '61–100' },
        { min: 101, max: 300, threshold: 5, modifier: 4, label: '101–300' },
        { min: 301, max: 1000, threshold: 4, modifier: 5, label: '301–1000' },
        { min: 1001, max: Infinity, threshold: 3, modifier: 6, label: 'Более 1000' }
    ];

    var DETECTION_TERRAIN = [
        { id: 'open', name: 'Открытая местность', modifier: 0, aliases: ['открытая', 'open', 'desert', 'пустыня', 'coast', 'побережье', 'rivers', 'реки'] },
        { id: 'broken', name: 'Пересечённая местность, горы', modifier: -1, aliases: ['пересечённая', 'broken', 'mountains', 'горы', 'hills', 'холмы', 'woodedHills', 'лесистые холмы'] },
        { id: 'forest', name: 'Густой лес', modifier: -2, aliases: ['густой лес', 'forest', 'лес', 'thickets', 'чащоба', 'jungle', 'джунгли'] },
        { id: 'swamp', name: 'Болото, городская застройка', modifier: -3, aliases: ['болото', 'swamp', 'city', 'город', 'городская застройка', 'settlement'] }
    ];

    function detectionEffectiveSize(spec, opts) {
        opts = opts || {};
        if (typeof spec === 'number') return ii5Whole(spec, 'Численность отряда', true);
        if (!spec || typeof spec !== 'object') throw new Error('Нужна численность отряда или её эквивалент');
        if (spec.effective !== undefined) return ii5Whole(spec.effective, 'Эффективная численность', true);
        if (spec.size !== undefined) return ii5Whole(spec.size, 'Численность отряда', true);
        if (spec.value !== undefined) return ii5Whole(spec.value, 'Численность отряда', true);
        if (spec.count !== undefined) return ii5Whole(spec.count, 'Численность отряда', true);
        var total = 0;
        if (spec.humans !== undefined) total += ii5Whole(spec.humans, 'Люди', true);
        if (spec.horses !== undefined) total += 3 * ii5Whole(spec.horses, 'Лошади', true);
        if (spec.wagons !== undefined) total += 15 * ii5Whole(spec.wagons, 'Повозки', true);
        if (spec.airborne !== undefined) {
            var airborne = ii5Whole(spec.airborne, 'Воздушные разведчики', true);
            total += (opts.forSearch === false ? 1 : 1000) * airborne;
        }
        if (spec.others !== undefined) {
            if (!Array.isArray(spec.others)) throw new Error('others должен быть массивом');
            spec.others.forEach(function (entry) {
                if (!entry || entry.count === undefined || entry.equivalent === undefined) throw new Error('Нужны count и equivalent');
                total += ii5Number(entry.count, 'Численность группы', true) * ii5Number(entry.equivalent, 'Эквивалент группы', true);
            });
        }
        if (!total && spec.humans === undefined && spec.horses === undefined && spec.wagons === undefined && spec.airborne === undefined && spec.others === undefined) {
            throw new Error('Эффективная численность не задана');
        }
        return total;
    }

    function detectionBracket(size) {
        var value = ii5Number(size, 'Эффективная численность', true);
        for (var i = 0; i < DETECTION_BRACKETS.length; i++) {
            if (value >= DETECTION_BRACKETS[i].min && value <= DETECTION_BRACKETS[i].max) return DETECTION_BRACKETS[i];
        }
        return DETECTION_BRACKETS[DETECTION_BRACKETS.length - 1];
    }

    function detectionTerrain(value) {
        if (value === undefined || value === null) return { id: 'open', name: 'Не указана', modifier: 0, source: 'Рефери не указал местность' };
        if (typeof value === 'number') return { id: 'override', name: 'Поправка Рефери', modifier: value };
        if (Array.isArray(value)) throw new Error('Применяется одна местность; поправки разных классов не складываются');
        var terrain = ii5Find(DETECTION_TERRAIN, value, 'местности обнаружения');
        if (!terrain) throw new Error('Не указана местность обнаружения');
        return terrain;
    }

    function detectionRangerBonus(opts, mode) {
        var ranger = opts.ranger && typeof opts.ranger === 'object' ? opts.ranger : null;
        var enabled = mode === 'search'
            ? (opts.rangerSearch !== undefined ? Boolean(opts.rangerSearch) : Boolean(ranger && ranger.search))
            : (opts.rangerEvasion !== undefined ? Boolean(opts.rangerEvasion) : Boolean(ranger && ranger.evasion));
        if (!enabled) return { applies: false, modifier: 0 };
        var familiar = opts.rangerFamiliar !== undefined ? Boolean(opts.rangerFamiliar) : Boolean(ranger && ranger.familiar);
        if (!familiar) {
            return { applies: false, modifier: 0, note: 'Преимущество Егеря требует знакомой природной среды или равноценной подготовки' };
        }
        return { applies: true, modifier: mode === 'search' ? 1 : -1 };
    }

    function detectionSearchState(opts) {
        var previous = opts.searchState ? ii5Clone(opts.searchState) : null;
        var key = opts.searchKey !== undefined ? opts.searchKey : (previous ? previous.key : null);
        var day = opts.day !== undefined ? opts.day : (previous ? previous.day : null);
        if (previous && previous.checks > 0 && key !== null && previous.key === key && previous.day === day && !opts.change) {
            return {
                status: 'duplicate',
                check: false,
                detected: null,
                reason: 'duplicate',
                searchState: previous,
                note: 'Повторная проверка в тот же день без новых сведений не производится',
                rng: false,
                source: 'Поиск и скрытное передвижение'
            };
        }
        return { status: 'allowed', check: true, searchState: previous, key: key, day: day };
    }

    function detectionCheck(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var prior = detectionSearchState(opts);

        var earlyTerrain = detectionTerrain(opts.terrain !== undefined ? opts.terrain : (opts.searching && opts.searching.terrain));
        if (opts.automatic || (opts.controlledPassage && !opts.bypassObservers)) {
            return {
                status: 'automatic', check: false, detected: true,
                reveal: opts.direct === false ? 'signs' : 'direct',
                threshold: null, terrain: earlyTerrain,
                reason: opts.controlledPassage && !opts.bypassObservers ? 'controlled-passage' : 'automatic',
                searchState: prior.searchState,
                note: 'Обнаружение очевидно; бросок не требуется', rng: false,
                source: 'Обнаружение и уклонение'
            };
        }
        if (opts.impossible) {
            return {
                status: 'impossible', check: false, detected: false,
                threshold: null, terrain: earlyTerrain, reason: 'impossible',
                searchState: prior.searchState,
                note: 'Обнаружение невозможно; бросок не требуется', rng: false,
                source: 'Обнаружение и уклонение'
            };
        }
        if (opts.known) {
            var earlyKnown = opts.known;
            var earlyDetected = earlyKnown.detected !== undefined ? Boolean(earlyKnown.detected) : earlyKnown.status === 'detected';
            return {
                status: earlyKnown.status || (earlyDetected ? (earlyKnown.reveal === 'signs' ? 'signs' : 'detected') : 'not-detected'),
                check: false, detected: earlyDetected, reveal: earlyKnown.reveal || null,
                threshold: null, terrain: earlyTerrain, searchState: prior.searchState,
                note: earlyKnown.note || 'Результат уже известен; бросок не повторяется', rng: false,
                source: 'Обнаружение и уклонение'
            };
        }
        if (opts.referee) {
            return {
                status: 'referee', check: false, detected: null, threshold: null,
                terrain: earlyTerrain, searchState: prior.searchState,
                note: opts.refereeNote || 'Обстоятельства требуют решения Рефери; бросок не производится',
                rng: false, source: 'Обнаружение и уклонение'
            };
        }
        if (prior.status === 'duplicate') return prior;

        var hidingInput = opts.hiding !== undefined ? opts.hiding : opts.hidingSize;
        var searchingInput = opts.searching !== undefined ? opts.searching : opts.searchingSize;
        if (hidingInput === undefined) throw new Error('Нужна численность скрывающегося отряда');
        var observers = opts.observers !== undefined ? opts.observers : (opts.searching && opts.searching.observers !== undefined ? opts.searching.observers : null);
        if (observers !== null) ii5Whole(observers, 'Наблюдатели', true);
        if (searchingInput === undefined && observers !== null) searchingInput = { humans: observers, observers: observers };
        if (searchingInput && typeof searchingInput === 'object' && searchingInput.observers !== undefined
            && searchingInput.size === undefined && searchingInput.humans === undefined
            && searchingInput.effective === undefined && searchingInput.value === undefined && searchingInput.count === undefined) {
            searchingInput = { humans: searchingInput.observers, observers: searchingInput.observers };
        }
        if (observers === 0) searchingInput = { humans: 1 };
        if (searchingInput === undefined) throw new Error('Нужна численность ищущего отряда');
        var hidingSize = detectionEffectiveSize(hidingInput, { forSearch: false });
        var searchingSize = detectionEffectiveSize(searchingInput, { forSearch: true });
        var effectiveSearchingSize = observers !== null ? Math.min(searchingSize, observers) : searchingSize;
        var hidingBracket = hidingSize > 0 ? detectionBracket(hidingSize) : null;
        var searchingBracket = detectionBracket(effectiveSearchingSize);
        var terrain = detectionTerrain(opts.terrain !== undefined ? opts.terrain : (opts.searching && opts.searching.terrain));
        var activeSearch = opts.activeSearch !== undefined
            ? Boolean(opts.activeSearch)
            : (opts.searching && opts.searching.activeSearch !== undefined ? Boolean(opts.searching.activeSearch) : true);
        var rangerSearch = detectionRangerBonus(opts, 'search');
        var rangerEvasion = detectionRangerBonus(opts, 'evasion');
        const smuggler = !rangerEvasion.applies && opts.smugglerEvasion && opts.smugglerFamiliar;
        var override = opts.override !== undefined ? opts.override : 0;
        if (typeof override !== 'number' || !isFinite(override)) throw new Error('Поправка Рефери должна быть числом');

        function finish(status, extra) {
            var state = prior.searchState || { key: prior.key, day: prior.day, checks: 0 };
            state = ii5Clone(state);
            state.checks = (state.checks || 0) + 1;
            if (state.key === null || state.key === undefined) state.key = prior.key;
            if (state.day === null || state.day === undefined) state.day = prior.day;
            return Object.assign({
                status: status,
                check: true,
                detected: null,
                threshold: hidingBracket ? hidingBracket.threshold : null,
                hidingSize: hidingSize,
                searchingSize: searchingSize,
                effectiveSearchingSize: effectiveSearchingSize,
                hidingBracket: hidingBracket,
                searchingBracket: searchingBracket,
                terrain: terrain,
                searchState: state,
                source: 'Обнаружение и уклонение'
            }, extra || {});
        }

        if (opts.automatic || (opts.controlledPassage && !opts.bypassObservers)) {
            return {
                status: 'automatic',
                check: false,
                detected: true,
                reveal: opts.direct === false ? 'signs' : 'direct',
                threshold: hidingBracket ? hidingBracket.threshold : null,
                terrain: terrain,
                reason: opts.controlledPassage && !opts.bypassObservers ? 'controlled-passage' : 'automatic',
                searchState: prior.searchState,
                note: 'Обнаружение очевидно; бросок не требуется',
                rng: false,
                source: 'Обнаружение и уклонение'
            };
        }
        if (opts.impossible) {
            return {
                status: 'impossible',
                check: false,
                detected: false,
                threshold: hidingBracket ? hidingBracket.threshold : null,
                terrain: terrain,
                reason: 'impossible',
                searchState: prior.searchState,
                note: 'Обнаружение невозможно; бросок не требуется',
                rng: false,
                source: 'Обнаружение и уклонение'
            };
        }
        if (opts.known) {
            var known = opts.known;
            var knownDetected = known.detected !== undefined ? Boolean(known.detected) : known.status === 'detected';
            return {
                status: known.status || (knownDetected ? (known.reveal === 'signs' ? 'signs' : 'detected') : 'not-detected'),
                check: false,
                detected: knownDetected,
                reveal: known.reveal || null,
                threshold: hidingBracket ? hidingBracket.threshold : null,
                terrain: terrain,
                searchState: prior.searchState,
                note: known.note || 'Результат уже известен; бросок не повторяется',
                rng: false,
                source: 'Обнаружение и уклонение'
            };
        }
        if (observers === 0 || searchingSize === 0) {
            return {
                status: 'not-detected',
                check: false,
                detected: false,
                threshold: hidingBracket ? hidingBracket.threshold : null,
                terrain: terrain,
                reason: 'no-observers',
                searchState: prior.searchState,
                note: 'Нет участников, способных вести наблюдение или поиск; обычная проверка невозможна',
                rng: false,
                source: 'Обнаружение и уклонение'
            };
        }
        if (opts.referee) {
            return {
                status: 'referee',
                check: false,
                detected: null,
                threshold: hidingBracket ? hidingBracket.threshold : null,
                terrain: terrain,
                searchState: prior.searchState,
                note: opts.refereeNote || 'Обстоятельства требуют решения Рефери; бросок не производится',
                rng: false,
                source: 'Обнаружение и уклонение'
            };
        }
        if (hidingBracket === null) {
            return {
                status: 'not-detected',
                check: false,
                detected: false,
                threshold: null,
                terrain: terrain,
                reason: 'no-hiding-party',
                searchState: prior.searchState,
                note: 'Скрывающегося отряда нет',
                rng: false,
                source: 'Обнаружение и уклонение'
            };
        }

        var modifier = searchingBracket.modifier + terrain.modifier + override;
        if (!activeSearch) modifier -= 2;
        if (opts.tracks) modifier += 2;
        if (rangerSearch.applies) modifier += rangerSearch.modifier;
        if (rangerEvasion.applies) modifier += rangerEvasion.modifier;
        else if (smuggler) modifier--;
        var dice;
        var sum;
        if (opts.dice) {
            if (!Array.isArray(opts.dice) || opts.dice.length !== 2) throw new Error('dice должен содержать две грани');
            assertFace(opts.dice[0], 6);
            assertFace(opts.dice[1], 6);
            dice = [opts.dice[0], opts.dice[1]];
            sum = dice[0] + dice[1];
        } else if (opts.sum !== undefined) {
            if (!isWholeNumber(opts.sum) || opts.sum < 2 || opts.sum > 12) throw new Error('Сумма обнаружения должна быть 2–12');
            dice = null;
            sum = opts.sum;
        } else {
            dice = [rng.d6('2к6 обнаружения'), rng.d6('2к6 обнаружения')];
            sum = dice[0] + dice[1];
        }
        var naturalTwelve = dice !== null && dice[0] === 6 && dice[1] === 6;
        var total = sum + modifier;
        var success = naturalTwelve || total >= hidingBracket.threshold;
        var direct = opts.direct === true;
        var status = success ? (direct ? 'detected' : 'signs') : 'not-detected';
        var result = finish(status, {
            dice: dice,
            sum: sum,
            modifier: modifier,
            total: total,
            naturalTwelve: naturalTwelve,
            detected: success,
            reveal: success ? (direct ? 'direct' : 'signs') : null,
            evasion: success ? null : 'possible',
            modifiers: {
                searching: searchingBracket.modifier,
                terrain: terrain.modifier,
                noActiveSearch: activeSearch ? 0 : -2,
                tracks: opts.tracks ? 2 : 0,
                rangerSearch: rangerSearch.applies ? rangerSearch.modifier : 0,
                rangerEvasion: rangerEvasion.applies ? rangerEvasion.modifier : 0,
                smugglerEvasion: smuggler ? -1 : 0,
                override: override
            },
            notes: [rangerSearch.note, rangerEvasion.note].filter(Boolean)
        });
        result.rng = !opts.dice && opts.sum === undefined;
        result.note = success
            ? (direct ? 'Прямое обнаружение' : 'Обнаружены признаки присутствия; точное укрытие не раскрыто')
            : 'Обнаружение не удалось; скрывающийся отряд может избежать встречи';
        return result;
    }

    function detectionIndependentChecks(list, rng) {
        if (!Array.isArray(list) || !list.length) throw new Error('Нужен список независимых групп');
        list.forEach(function (spec) { detectionCheck(Object.assign({ sum: 7 }, spec), createRollSource([])); });
        return list.map(function (spec, index) {
            var result = detectionCheck(spec, rng);
            result.group = spec.id || ('group-' + (index + 1));
            return result;
        });
    }

    var detection = {
        brackets: DETECTION_BRACKETS,
        terrains: DETECTION_TERRAIN,
        effectiveSize: detectionEffectiveSize,
        bracket: detectionBracket,
        terrainModifier: detectionTerrain,
        rangerBonus: detectionRangerBonus,
        check: detectionCheck,
        independentChecks: detectionIndependentChecks
    };

    // ---------- surprise ----------

    function surpriseThreshold(side,opts) {
        // Предупреждение снижает порог до 1 и при засаде: предупреждённый отряд не застигнут врасплох.
        if (side.rangerWarning || (side.id==='party' && opts.rangerWarning)) return 1;
        if (side.id==='party' && opts.ambush && ['lion','tiger','tigbanua'].includes(opts.articleId)) return 3;
        return 2;
    }

    function encounterSurprise(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var sides = opts.sides;
        if (!sides) {
            if (opts.party && opts.opponent) sides = [{ id: 'party' }, { id: 'opponent' }];
            else return { status: 'not-applicable', sides: [], note: 'Стороны не заданы', rng: false };
        }
        if (!Array.isArray(sides) || !sides.length) throw new Error('sides должен быть непустым массивом');
        var seen = {};
        sides.forEach(function (side) {
            if (!side || !side.id) throw new Error('У стороны должен быть id');
            if (seen[side.id]) throw new Error('Повторный id стороны: ' + side.id);
            seen[side.id] = true;
        });
        var out = [];
        var rolled = false;
        sides.forEach(function (side, index) {
            var value;
            var source;
            if (side.surprised !== undefined) {
                value = Boolean(side.surprised);
                source = 'known';
            } else if (side.override !== undefined) {
                value = Boolean(side.override);
                source = 'override';
            } else if (opts.known && opts.known[side.id] !== undefined) {
                value = Boolean(opts.known[side.id]);
                source = 'known';
            } else {
                var face = rng.d6('к6 внезапности: ' + side.id);
                const threshold = surpriseThreshold(side,opts);
                value = face <= threshold;
                rolled = true;
                out.push({ id: side.id, surprised: value, roll: face, threshold, source: 'roll' });
                return;
            }
            out.push({ id: side.id, surprised: value, roll: null, source: source });
        });
        var mutual = out.length > 1 && out.every(function (s) { return s.surprised; });
        return {
            status: 'resolved',
            sides: out,
            mutual: mutual,
            rng: rolled,
            note: mutual ? 'Возможна взаимная внезапность' : null,
            source: 'Встречи. Внезапность'
        };
    }

    // ---------- reaction ----------

    var REACTION_ROWS = [
        { max: 2, id: 'worst', label: 'Худшая из возможных', aliases: ['худшая', 'worst'] },
        { min: 3, max: 5, id: 'negative', label: 'Отрицательная', aliases: ['отрицательная', 'negative'] },
        { min: 6, max: 8, id: 'ambiguous', label: 'Неоднозначная', aliases: ['неоднозначная', 'ambiguous'] },
        { min: 9, max: 11, id: 'positive', label: 'Положительная', aliases: ['положительная', 'positive'] },
        { min: 12, max: Infinity, id: 'best', label: 'Лучшая из возможных', aliases: ['лучшая', 'best'] }
    ];

    function reactionRow(total) {
        for (var i = 0; i < REACTION_ROWS.length; i++) {
            var row = REACTION_ROWS[i];
            if ((row.min === undefined || total >= row.min) && total <= row.max) return row;
        }
        return REACTION_ROWS[REACTION_ROWS.length - 1];
    }

    function reactionKnown(value) {
        if (!value) return null;
        if (typeof value === 'object') value = value.id || value.label || value.reaction;
        for (var i = 0; i < REACTION_ROWS.length; i++) {
            var row = REACTION_ROWS[i];
            if (row.id === value || ii5Lower(row.label) === ii5Lower(value)) return row;
            for (var a = 0; a < row.aliases.length; a++) {
                if (ii5Lower(row.aliases[a]) === ii5Lower(value)) return row;
            }
        }
        throw new Error('Неизвестная реакция: ' + value);
    }

    function encounterReaction(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        if (opts.intentionsKnown) {
            return {
                status: 'not-required',
                check: false,
                reaction: opts.known || null,
                note: 'Намерения известны; реакция не разыгрывается',
                rng: false,
                source: 'Встречи. Реакция'
            };
        }
        var known = opts.known !== undefined ? reactionKnown(opts.known) : null;
        if (known) {
            return { status: 'known', check: false, reaction: known, total: null, rng: false, source: 'Встречи. Реакция' };
        }
        if (opts.articleId === 'centaur') {
            const total = rng.d2d6('Реакция кентавров');
            const extra = opts.humanWoman && total===7 ? rng.d6('Кентавры при результате 7') : null;
            const attack = total <= (opts.humanWoman ? 3 : 5);
            const invite = opts.humanWoman ? total>=8 || extra>=4 : total>=9;
            return {status:'resolved',check:true,rng:true,total,extra,source:'Приложение I. Кентавр',
                reaction:{id:attack?'attack':invite?'invite':'pass',
                    label:attack?'Нападают':invite?'Приглашают в гости':'Пропускают путников'}};
        }
        var peoples = opts.peoples || (opts.relation && opts.relation.peoples);
        if (peoples) {
            if (!Array.isArray(peoples) || peoples.length !== 2) throw new Error('peoples должен содержать два народа');
            var relation = faeBetween(peoples[0], peoples[1]);
            if (relation.action !== 'no-special-rule' && relation.randomOverride === false) {
                var id = (relation.action === 'attack' || relation.action === 'attack-on-sight') ? 'worst'
                    : (relation.action === 'never-attack' ? 'best' : 'ambiguous');
                return {
                    status: 'determined',
                    check: false,
                    reaction: reactionRow(id === 'worst' ? 2 : (id === 'best' ? 12 : 7)),
                    relation: relation,
                    note: 'Поведение определено отношениями народов; случайная реакция не отменяет правило',
                    rng: false,
                    source: 'Приложение I. Народы фэйри. Отношения'
                };
            }
        }
        var modifier = 0;
        if (opts.modifier !== undefined) {
            if (typeof opts.modifier !== 'number' || !isFinite(opts.modifier)) throw new Error('Поправка реакции должна быть числом');
            modifier += opts.modifier;
        }
        if (opts.modifiers !== undefined) {
            if (!Array.isArray(opts.modifiers)) throw new Error('modifiers должен быть массивом');
            opts.modifiers.forEach(function (m) {
                if (typeof m !== 'number' || !isFinite(m)) throw new Error('Поправка реакции должна быть числом');
                modifier += m;
            });
        }
        var dice;
        var sum;
        if (opts.dice) {
            if (!Array.isArray(opts.dice) || opts.dice.length !== 2) throw new Error('dice должен содержать две грани');
            assertFace(opts.dice[0], 6);
            assertFace(opts.dice[1], 6);
            dice = [opts.dice[0], opts.dice[1]];
            sum = dice[0] + dice[1];
        } else if (opts.sum !== undefined) {
            if (!isWholeNumber(opts.sum) || opts.sum < 2 || opts.sum > 12) throw new Error('Сумма реакции должна быть 2–12');
            dice = null;
            sum = opts.sum;
        } else {
            dice = [rng.d6('2к6 реакции'), rng.d6('2к6 реакции')];
            sum = dice[0] + dice[1];
        }
        var total = sum + modifier;
        var row = reactionRow(total);
        return {
            status: 'resolved',
            check: true,
            dice: dice,
            sum: sum,
            modifier: modifier,
            total: total,
            reaction: row,
            note: row.id === 'worst'
                ? 'Худшая реакция не означает автоматического начала боя'
                : (row.id === 'best' ? 'Лучшая реакция не отменяет намерений и обстоятельств' : null),
            rng: !opts.dice && opts.sum === undefined,
            source: 'Встречи. Реакция'
        };
    }

    // ---------- placement ----------

    var PLACEMENT_ACTIVITIES = [
        { id: 'ambush', name: 'Засада' },
        { id: 'hiding', name: 'Скрывается' },
        { id: 'foraging', name: 'Добывает припасы' },
        { id: 'marching', name: 'Идёт маршем' },
        { id: 'positioned', name: 'Занял позиции' },
        { id: 'searching', name: 'Ведёт поиск' }
    ];

    var PLACEMENT_DISTANCES = [
        { id: 'near', name: 'Рядом', min: 0, max: 25 },
        { id: 'close', name: 'Близко', min: 25, max: 50 },
        { id: 'nearby', name: 'Неподалёку', min: 50, max: 150 },
        { id: 'far', name: 'Далеко', min: 150, max: Infinity }
    ];

    function placementActivity(value) {
        if (value && typeof value === 'object' && value.id) value = value.id;
        var key = ii5Lower(value);
        for (var i = 0; i < PLACEMENT_ACTIVITIES.length; i++) {
            if (ii5Lower(PLACEMENT_ACTIVITIES[i].id) === key || ii5Lower(PLACEMENT_ACTIVITIES[i].name) === key) return PLACEMENT_ACTIVITIES[i];
        }
        throw new Error('Неизвестное действие отряда: ' + value);
    }

    function placementRoles(parts, total) {
        if (!parts) return [{ key: 'members', label: 'Участники', count: total, category: 'rankAndFile' }];
        if (!Array.isArray(parts)) throw new Error('parts должен быть массивом');
        var out = parts.map(function (part) {
            if (!part || typeof part !== 'object') throw new Error('Роль должна быть объектом');
            var count = part.count !== undefined ? part.count : part.number;
            ii5Whole(count, part.label || part.key || 'Численность роли', true);
            return Object.assign({}, part, { count: count });
        });
        var sum = out.reduce(function (s, p) { return p.includedInTotal === false ? s : s + p.count; }, 0);
        if (total !== undefined && total !== null && sum !== total) {
            throw new Error('Сумма ролей не совпадает с численностью: ' + sum + ' ≠ ' + total);
        }
        return out;
    }

    function placementSplit(parts, groupCount) {
        var groups = [];
        for (var i = 0; i < groupCount; i++) groups.push([]);
        parts.forEach(function (part) {
            var base = Math.floor(part.count / groupCount);
            var remainder = part.count - base * groupCount;
            for (var g = 0; g < groupCount; g++) {
                var count = base + (g < remainder ? 1 : 0);
                if (count > 0) groups[g].push(Object.assign({}, part, { count: count }));
            }
        });
        return groups;
    }

    function placementGroupView(parts, index, direct) {
        var total = parts.reduce(function (s, p) { return s + p.count; }, 0);
        var includedTotal = parts.reduce(function (s, p) { return p.includedInTotal === false ? s : s + p.count; }, 0);
        return {
            index: index,
            direct: direct,
            parts: parts,
            total: total,
            includedTotal: includedTotal,
            distance: direct ? PLACEMENT_DISTANCES[0] : PLACEMENT_DISTANCES[2],
            roles: parts.map(function (p) { return p.key; })
        };
    }

    function encounterPlace(opts) {
        opts = opts || {};
        if (opts.knownPlacement) {
            return {
                status: 'known',
                placement: ii5Clone(opts.knownPlacement),
                regenerated: false,
                rng: false,
                note: 'Известное расположение не пересобирается'
            };
        }
        var activity = placementActivity(opts.activity);
        var total = opts.total !== undefined ? ii5Whole(opts.total, 'Численность отряда', true) : null;
        var parts = placementRoles(opts.parts, total);
        if (total === null) total = parts.reduce(function (s, p) { return s + p.count; }, 0);
        if (total === 0) throw new Error('Численность отряда должна быть положительной');
        var roles = parts.map(function (p) { return Object.assign({}, p); });
        var base = {
            status: 'resolved',
            activity: activity,
            total: total,
            parts: roles,
            rng: false,
            source: 'Расположение отрядов и подкрепления',
            distances: PLACEMENT_DISTANCES
        };
        if (activity.id === 'positioned') {
            if (opts.distributed || opts.positions) {
                return Object.assign(base, {
                    formation: 'distributed',
                    positions: opts.positions !== undefined ? ii5Clone(opts.positions) : { status: 'referee' },
                    groups: [placementGroupView(roles, 0, true)],
                    directGroup: 0,
                    nearbyGroups: [],
                    note: 'Отряд распределён между известными позициями; конкретное распределение задаёт Рефери'
                });
            }
            return Object.assign(base, {
                formation: 'concentrated',
                groups: [placementGroupView(roles, 0, true)],
                directGroup: 0,
                nearbyGroups: [],
                note: 'Отряд сосредоточен в лагере, логове или у охраняемого объекта; при необходимости Рефери распределяет силы по позициям'
            });
        }
        if (activity.id === 'ambush') {
            return Object.assign(base, {
                formation: 'concealed-ambush',
                concealed: true,
                cover: 'nearby-cover',
                positionsKnownUntil: 'detection-or-attack',
                groups: [placementGroupView(roles, 0, true)],
                directGroup: 0,
                nearbyGroups: [],
                note: 'Позиции скрыты до обнаружения или нападения'
            });
        }
        if (activity.id === 'hiding') {
            return Object.assign(base, {
                formation: 'concealed',
                concealed: true,
                groups: [placementGroupView(roles, 0, true)],
                directGroup: 0,
                nearbyGroups: [],
                note: 'Рефери тайно размещает отряд в подходящем укрытии'
            });
        }
        if (activity.id === 'marching') {
            return Object.assign(base, {
                formation: 'column',
                column: true,
                scouts: opts.scouts !== undefined ? opts.scouts : { status: 'referee' },
                groups: [placementGroupView(roles, 0, true)],
                directGroup: 0,
                nearbyGroups: [],
                note: 'Колонна на дороге, тропе или маршруте; длину колонны и положение дозорных определяет Рефери'
            });
        }
        if (activity.id === 'searching' || activity.id === 'foraging') {
            var groupCount = Math.min(3, total);
            var split = placementSplit(roles, groupCount);
            var groups = split.map(function (groupParts, index) { return placementGroupView(groupParts, index, index === 0); });
            var conservation = {
                total: groups.reduce(function (s, g) { return s + g.total; }, 0),
                roles: roles.reduce(function (acc, role) {
                    var sum = groups.reduce(function (s, g) {
                        return s + g.parts.filter(function (p) { return p.key === role.key; }).reduce(function (n, p) { return n + p.count; }, 0);
                    }, 0);
                    acc.push({ key: role.key, expected: role.count, actual: sum, ok: sum === role.count });
                    return acc;
                }, [])
            };
            var special = roles.filter(function (p) {
                return p.category === 'leaders' || p.category === 'mounts' || p.category === 'separate';
            });
            return Object.assign(base, {
                formation: 'separated',
                groups: groups,
                directGroup: 0,
                nearbyGroups: groups.slice(1).map(function (g) { return g.index; }),
                conservation: conservation,
                refereeAssignment: special.length > 0,
                note: 'Одна группа участвует во встрече непосредственно, остальные находятся в окрестностях; население и роли сохраняются'
            });
        }
        return Object.assign(base, { formation: 'referee', note: 'Расположение определяет Рефери' });
    }

    var placement = {
        activities: PLACEMENT_ACTIVITIES,
        distances: PLACEMENT_DISTANCES,
        place: encounterPlace
    };
    // ---------- reinforcements ----------

    function reinforcementDirection(value) {
        if (value === undefined || value === null) return null;
        return navDirection(value);
    }

    function reinforcementMinutes(group) {
        if (group.distanceMeters !== undefined && group.speedMetersPerMinute !== undefined) {
            var meters = ii5Number(group.distanceMeters, 'Расстояние', true);
            var speed = ii5Number(group.speedMetersPerMinute, 'Скорость', false);
            return Math.ceil(meters / speed);
        }
        if (group.distanceKm !== undefined && group.speedKmPerHour !== undefined) {
            var km = ii5Number(group.distanceKm, 'Расстояние', true);
            var kmh = ii5Number(group.speedKmPerHour, 'Скорость', false);
            return Math.ceil(km / kmh * 60);
        }
        if (group.distanceHexes !== undefined && group.speedHexesPerDay !== undefined) {
            var hexes = ii5Number(group.distanceHexes, 'Расстояние', true);
            var perDay = ii5Number(group.speedHexesPerDay, 'Скорость', false);
            var metersPerMinute = perDay * HEX_KM * 1000 / (TRAVEL_DAY.travelHours * 60);
            return Math.ceil(hexes * HEX_KM * 1000 / metersPerMinute);
        }
        if (group.distanceMeters !== undefined && group.speedMetersPerRound !== undefined) {
            var m2 = ii5Number(group.distanceMeters, 'Расстояние', true);
            var perRound = ii5Number(group.speedMetersPerRound, 'Скорость', false);
            return Math.ceil(m2 / (perRound * 10));
        }
        if (group.distanceMeters !== undefined && group.speedMetersPerRound === undefined && group.speedMetersPerMinute === undefined) {
            return null;
        }
        return null;
    }

    function reinforcementGroupView(group, ctx, rng) {
        var id = group.id || ('group-' + (ctx.index + 1));
        var result = {
            id: id,
            count: group.count !== undefined ? ii5Whole(group.count, 'Численность подкрепления', true) : null,
            roleKey: group.roleKey || null,
            label: group.label || group.roleKey || id,
            informed: group.informed === undefined ? ctx.notified !== false : Boolean(group.informed),
            activity: group.activity || 'прежняя деятельность',
            arrivalMinutes: null,
            direction: null,
            directionRoll: null,
            waitingFor: group.waitsFor || null,
            source: group.source || null
        };
        if (!result.informed) {
            result.status = 'unaware';
            result.note = 'Группа не знает о столкновении и продолжает прежнюю деятельность';
            return result;
        }
        if (group.passable === false || group.terrainPassable === false) {
            result.status = 'blocked';
            result.note = 'Непроходимая местность; прибытие невозможно без обхода';
            return result;
        }
        if (group.arrivalMinutes !== undefined) {
            result.arrivalMinutes = ii5Number(group.arrivalMinutes, 'Время прибытия', true);
            result.arrivalSource = 'known';
        } else {
            var computed = reinforcementMinutes(group);
            if (computed !== null) {
                result.arrivalMinutes = computed;
                result.arrivalSource = 'distance';
            } else {
                var face = group.delayRoll !== undefined ? group.delayRoll : rng.d6('к6 минут подкрепления: ' + id);
                assertFace(face, 6);
                result.arrivalMinutes = face;
                result.delayRoll = face;
                result.arrivalSource = 'd6-minutes';
            }
        }
        result.notificationMinutes = group.notificationMinutes !== undefined ? ii5Number(group.notificationMinutes, 'Время получения сигнала', true) : 0;
        result.arrivalAfterNotification = result.arrivalMinutes;
        result.arrivalMinutes += result.notificationMinutes;
        if (group.direction !== undefined) {
            result.direction = reinforcementDirection(group.direction);
            result.directionSource = 'known';
        } else if (group.directionKnown) {
            throw new Error('Направление указано как известное, но не задано: ' + id);
        } else if (group.directionRoll !== undefined) {
            assertFace(group.directionRoll, 6);
            result.directionRoll = group.directionRoll;
            result.direction = NAV_DIRECTIONS[group.directionRoll - 1];
            result.directionSource = 'known-roll';
        } else {
            var dirFace = rng.d6('к6 направления подкрепления: ' + id);
            result.directionRoll = dirFace;
            result.direction = NAV_DIRECTIONS[dirFace - 1];
            result.directionSource = 'roll';
            if (ctx.blockedDirections && ctx.blockedDirections.indexOf(result.direction.id) >= 0) {
                result.directionBlocked = true;
                result.note = 'Выпавшее направление непроходимо; повторный бросок не производится, нужно решение Рефери';
            }
        }
        result.status = result.directionBlocked ? 'blocked-direction' : 'arriving';
        return result;
    }

    function reinforcementsResolve(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var groups = opts.groups !== undefined ? opts.groups : (opts.group ? [opts.group] : null);
        if (!groups) throw new Error('Нужен список доступных групп подкрепления');
        if (!Array.isArray(groups) || !groups.length) throw new Error('groups должен быть непустым массивом');
        var seen = {};
        groups.forEach(function (g) {
            if (!g || !g.id) throw new Error('У группы подкрепления должен быть id');
            if (seen[g.id]) throw new Error('Повторный id группы подкрепления: ' + g.id);
            seen[g.id] = true;
            if (g.directionKnown && g.direction === undefined) throw new Error('Направление указано как известное, но не задано: ' + g.id);
        });
        var context = { notified: opts.notified, blockedDirections: opts.blockedDirections || [] };
        var views = groups.map(function (g, index) { return reinforcementGroupView(g, { index: index, notified: context.notified, blockedDirections: context.blockedDirections }, rng); });
        // Группа может задержаться, чтобы присоединиться к другой.
        var byId = {};
        views.forEach(function (v) { byId[v.id] = v; });
        var guard = 0;
        var changed = true;
        while (changed && guard++ < views.length * 2) {
            changed = false;
            views.forEach(function (v) {
                if (!v.waitingFor) return;
                var target = byId[v.waitingFor];
                if (!target) throw new Error('Нет группы ожидания: ' + v.waitingFor);
                if (target === v) throw new Error('Группа не может ждать саму себя');
                if (target.arrivalMinutes !== null && v.arrivalMinutes !== null && target.arrivalMinutes > v.arrivalMinutes) {
                    v.arrivalMinutes = target.arrivalMinutes;
                    v.waitedForArrival = true;
                    changed = true;
                }
            });
        }
        var arrivals = views.filter(function (v) { return v.status === 'arriving'; }).sort(function (a, b) { return a.arrivalMinutes - b.arrivalMinutes; });
        var unaware = views.filter(function (v) { return v.status === 'unaware'; });
        var blocked = views.filter(function (v) { return v.status === 'blocked' || v.status === 'blocked-direction'; });
        return {
            status: 'resolved',
            notified: context.notified !== false,
            groups: views,
            arrivals: arrivals,
            unaware: unaware,
            blocked: blocked,
            nextArrival: arrivals.length ? arrivals[0] : null,
            source: 'Расположение отрядов и подкрепления',
            note: 'Подкрепления прибывают только после получения сигнала или обнаружения схватки; действительные силы не увеличиваются'
        };
    }

    function reinforcementsDwarf(opts, rng) {
        opts = opts || {};
        if (opts.known) return { status: 'known', reinforcement: ii5Clone(opts.known), rng: false };
        if (!opts.called) return { status: 'none', reason: 'not-called', note: 'Вызова подкрепления не было', rng: false };
        rng = rng || createRollSource([]);
        var base = faeDwarfReinforcement({ called: true }, rng);
        if (base.status === 'none') return base;
        var arrival;
        var delayRoll = null;
        if (opts.arrivalMinutes !== undefined) {
            arrival = ii5Number(opts.arrivalMinutes, 'Время прибытия', true);
        } else if (opts.distanceKnown && opts.distanceMeters !== undefined && opts.speedMetersPerMinute !== undefined) {
            arrival = reinforcementMinutes(opts);
        } else {
            delayRoll = opts.delayRoll !== undefined ? opts.delayRoll : rng.d6('к6 × 10 минут подкрепления дварфов');
            assertFace(delayRoll, 6);
            arrival = delayRoll * 10;
        }
        return {
            status: 'reinforcement',
            kind: base.kind,
            roll: base.roll,
            party: base.party,
            arrivalMinutes: arrival,
            delayRoll: delayRoll,
            arrivalSource: delayRoll === null ? 'known' : 'd6x10-minutes',
            rng: true,
            source: 'Приложение I. Дварф. Дозор. Подкрепление'
        };
    }

    function reinforcementsTengu(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var result = tenguReinforcements(opts, rng);
        return Object.assign({ status: 'resolved', rng: true }, result, {
            note: 'Подкрепления тэнгу прибывают каждые три минуты; интервалы не заменяются общим к6 минут'
        });
    }

    function reinforcementsGoblin(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var total = opts.total;
        var opponents = opts.opponents;
        if (total === undefined || opponents === undefined) {
            return {
                status: 'needs-context', rng: false,
                needs: total === undefined ? ['total'] : ['opponents'],
                note: 'Для оценки превосходства нужны действительные силы обеих сторон'
            };
        }
        var attack = faeGoblinAttack(total, opponents);
        if (attack.status === 'needs-context') return Object.assign({ rng: false }, attack);
        if (attack.attacks) {
            return {
                status: 'immediate-attack',
                attack: attack,
                rng: false,
                note: 'Гоблины превосходят не менее чем три к двум и нападают; сбор племени не начинается',
                source: 'Приложение I. Гоблин. Встреча'
            };
        }
        var shadowRoll = opts.shadowRoll !== undefined ? opts.shadowRoll : rng.d6('к6 скрытного следования гоблинов');
        assertFace(shadowRoll, 6);
        if (opts.gatheringDays !== undefined) ii5Number(opts.gatheringDays, 'Дни сбора племени', false);
        if (shadowRoll > 3) {
            return {
                status: 'no-pursuit',
                attack: attack,
                shadowRoll: shadowRoll,
                rng: true,
                note: 'Гоблины не следуют за отрядом и не собирают племя',
                source: 'Приложение I. Гоблин. Встреча'
            };
        }
        var days = opts.gatheringDays !== undefined ? ii5Number(opts.gatheringDays, 'Дни сбора племени', false) : rng.d3('к3 дня сбора племени');
        var army = opts.availableArmy !== undefined
            ? { status: 'known', total: ii5Whole(opts.availableArmy, 'Действительные силы племени', true) }
            : { status: 'referee', min: 200, max: 2000, armoredShare: '1/5', kings: 5, note: 'Численность войска задаёт Рефери; готовые окрестные племена имеют приоритет' };
        return {
            status: 'gathering',
            attack: attack,
            shadowRoll: shadowRoll,
            gatheringDays: days,
            army: army,
            tacticalTiming: false,
            rng: true,
            note: 'Сбор племени измеряется днями, а не тактическими минутами; это не подкрепление текущего столкновения',
            source: 'Приложение I. Гоблин. Встреча'
        };
    }

    function reinforcementsElf(party, opts) {
        if (!party) throw new Error('Нужен сгенерированный эльфийский отряд');
        var result = faeDetachElves(party, opts || {});
        return Object.assign({ rng: false, source: 'Приложение I. Эльф. Выделение отряда' }, result);
    }

    function reinforcementsLairReserves(lair, opts) {
        opts = opts || {};
        if (!lair || !lair.population || !Array.isArray(lair.population.unassigned)) {
            throw new Error('Нужно готовое логово с распределённым населением');
        }
        var roles = lair.population.roles || [];
        var roleMap = {};
        roles.forEach(function (r) { roleMap[r.key] = r; });
        var groups = lair.population.unassigned.filter(function (u) {
            if (opts.includeSeparate ? false : u.includedInTotal === false) return false;
            if (opts.roleKeys && opts.roleKeys.indexOf(u.roleKey) < 0) return false;
            return u.count > 0;
        }).map(function (u) {
            var role = roleMap[u.roleKey] || {};
            return {
                id: 'lair-reserve-' + u.roleKey,
                roleKey: u.roleKey,
                label: u.label,
                count: u.count,
                creatureId: role.creatureId || null,
                category: role.category || null,
                informed: opts.informed !== false,
                source: 'Резерв логова; население не создаётся повторно'
            };
        });
        var total = groups.reduce(function (s, g) { return s + g.count; }, 0);
        return {
            status: 'resolved',
            groups: groups,
            total: total,
            assigned: lair.population.assigned ? ii5Clone(lair.population.assigned) : [],
            absent: lair.population.absent ? ii5Clone(lair.population.absent) : [],
            rng: false,
            note: 'Доступны только незанятые силы; вся популяция логова автоматически не разворачивается',
            source: 'Логово. Распределение охраны'
        };
    }

    function completeReinforcements(result, decisions) {
        decisions = decisions || {};
        var out = ii5Clone(result);
        if (result.totalGroups) {
            if (!Array.isArray(decisions.sizes) || decisions.sizes.length !== result.totalGroups) throw new Error('Укажите численность каждого отряда тэнгу.');
            Object.assign(out, tenguReinforcements({ groups: result.totalGroups, sizes: decisions.sizes,
                cityPopulation: result.cityPopulation === null ? undefined : result.cityPopulation }, createRollSource([])));
        } else if (result.army && result.army.status === 'referee') {
            var total = ii5Whole(decisions.total, 'Численность войска');
            if (total < result.army.min || total > result.army.max) throw new Error('Численность войска вне диапазона статьи.');
            out.army = Object.assign({}, result.army, { status: 'known', total: total });
        } else throw new Error('Нет незавершённых решений о подкреплении.');
        return out;
    }

    var reinforcements = {
        resolve: reinforcementsResolve,
        dwarf: reinforcementsDwarf,
        tengu: reinforcementsTengu,
        goblin: reinforcementsGoblin,
        elf: reinforcementsElf,
        lairReserves: reinforcementsLairReserves,
        complete: completeReinforcements,
        directions: NAV_DIRECTIONS,
        travelMinutes: reinforcementMinutes
    };

    // ---------- pursuit ----------

    var COVER_RULES = [
        { id: 'partial', name: 'Частичное', modifier: -1, aliases: ['частичное', 'partial'] },
        { id: 'significant', name: 'Значительное', modifier: -2, aliases: ['значительное', 'significant'] },
        { id: 'almost-full', name: 'Почти полное', modifier: -3, aliases: ['почти полное', 'almost-full', 'almostFull'] },
        { id: 'full', name: 'Полное', modifier: null, impossible: true, aliases: ['полное', 'full'] }
    ];

    function coverRule(value) {
        if (value === undefined || value === null) return { status: 'none', attackModifier: 0, attackImpossible: false };
        var list = Array.isArray(value) ? value : [value];
        if (!list.length) return { status: 'none', attackModifier: 0, attackImpossible: false };
        var worst = null;
        var worstIndex = -1;
        var visual = null;
        list.forEach(function (entry) {
            if (entry && entry.visual !== undefined) {
                var visualRule = ii5Find(COVER_RULES, entry.visual, 'зрительного укрытия');
                visual = visualRule;
                return;
            }
            var id = entry && entry.cover !== undefined ? entry.cover : (entry && entry.type !== undefined ? entry.type : entry);
            var rule = ii5Find(COVER_RULES, id, 'укрытия');
            if (!rule) throw new Error('Неизвестное укрытие: ' + id);
            var rank = rule.impossible ? 99 : Math.abs(rule.modifier);
            if (!worst || rank > worstIndex) {
                worst = rule;
                worstIndex = rank;
            }
        });
        if (!worst) return { status: 'visual-only', attackModifier: 0, attackImpossible: false, visualConcealment: visual, note: 'Зрительное укрытие не даёт поправки к БА', source: 'Укрытия' };
        return {
            status: worst.impossible ? 'impossible' : 'resolved',
            cover: worst,
            attackModifier: worst.modifier,
            attackImpossible: Boolean(worst.impossible),
            visualConcealment: visual,
            multiple: list.length > 1,
            note: worst.impossible
                ? 'Полное укрытие делает атаку невозможной'
                : 'Несколько препятствий оцениваются вместе; поправки не складываются. Укрытие не заменяет БЗ. Зрительное укрытие учитывается отдельно',
            source: 'Укрытия'
        };
    }

    var pursuit = {covers:COVER_RULES, cover:coverRule};
    // ---------- encounter selection and generation ----------

    var ENCOUNTER_MODES = ['daily', 'additional', 'prepared', 'manual'];
    var FAE_PEOPLE = {
        goblin: 'goblin',
        dwarf: 'dwarf',
        troll: 'troll',
        elf: 'elf',
        fairy: 'fairy',
        'dark-elf': 'dark-elf'
    };

    var ENCOUNTER_PROBABILITY = {
        open: { faces: [6], label: '6', threshold: '6' },
        broken: { faces: [5, 6], label: '5–6', threshold: '5–6' },
        difficult: { faces: [4, 5, 6], label: '4–6', threshold: '4–6' }
    };

    var ACTIVITY_ROWS = {
        2: { id: 'ambush', label: 'Засада' },
        3: { id: 'hiding', label: 'Скрывается' },
        4: { id: 'foraging', label: 'Добывает припасы' },
        5: { id: 'marching', label: 'Идёт маршем' },
        6: { id: 'positioned', label: 'Занял позиции' },
        7: { id: 'positioned', label: 'Занял позиции' },
        8: { id: 'positioned', label: 'Занял позиции' },
        9: { id: 'marching', label: 'Идёт маршем' },
        10: { id: 'foraging', label: 'Добывает припасы' },
        11: { id: 'searching', label: 'Ведёт поиск' },
        12: { id: 'ambush', label: 'Засада' }
    };

    function encounterTimePeriod(face) {
        assertFace(face, 6);
        if (face <= 2) return 'morning';
        if (face <= 4) return 'day';
        return 'eveningOrNight';
    }

    function encounterTimeLabel(period) {
        if (period === 'morning') return 'Утро';
        if (period === 'day') return 'День';
        return 'Вечер или ночь';
    }

    function encounterContextTime(period, night) {
        if (period === 'morning' || period === 'day') return 'day';
        if (night === true) return 'night';
        if (night === false) return 'evening';
        return undefined;
    }

    function encounterProbability(terrain) {
        var cls = travelEncounterClass(terrain);
        return Object.assign({ class: cls }, ENCOUNTER_PROBABILITY[cls]);
    }

    function encounterCheckEncounter(terrain, opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        var probability = encounterProbability(terrain);
        var face;
        if (opts.encounterRoll !== undefined) {
            assertFace(opts.encounterRoll, 6);
            face = opts.encounterRoll;
        } else {
            face = rng.d6('проверка встречи за день');
        }
        var hit = probability.faces.indexOf(face) >= 0;
        return {
            status: hit ? 'encounter' : 'no-encounter',
            encounter: hit,
            face: face,
            threshold: probability.threshold,
            faces: probability.faces.slice(),
            terrain: travelTerrain(terrain).id,
            class: probability.class,
            rng: opts.encounterRoll === undefined,
            source: 'Ход. Вероятность встречи'
        };
    }

    function encounterResolveTerrain(input, period, night) {
        if (input.terrain !== undefined) return { status: 'ok', terrain: travelTerrain(input.terrain).id };
        var pt = input.periodTerrain;
        if (pt) {
            var key = period === 'eveningOrNight'
                ? (night === true ? 'night' : (night === false ? 'evening' : 'eveningOrNight'))
                : period;
            if (pt[key] !== undefined) return { status: 'ok', terrain: travelTerrain(pt[key]).id };
            if (period === 'eveningOrNight') {
                if (pt.evening !== undefined && pt.night !== undefined) {
                    if (travelTerrain(pt.evening).id === travelTerrain(pt.night).id) return { status: 'ok', terrain: travelTerrain(pt.evening).id };
                    return { status: 'needs-context', needs: ['night'], reason: 'evening-or-night-terrain' };
                }
                if (pt.evening !== undefined) return { status: 'ok', terrain: travelTerrain(pt.evening).id, assumed: 'evening' };
                if (pt.night !== undefined) return { status: 'ok', terrain: travelTerrain(pt.night).id, assumed: 'night' };
            }
            return { status: 'needs-context', needs: ['terrain'], reason: 'period-terrain-missing' };
        }
        var route = input.route;
        if (route) {
            if (!Array.isArray(route) || !route.length) throw new Error('route должен быть непустым массивом');
            if (route.length === 1) return { status: 'ok', terrain: travelTerrain(route[0].terrain).id };
            var matches = route.filter(function (segment) {
                if (!segment || segment.terrain === undefined) throw new Error('Сегмент маршрута должен указывать местность');
                if (segment.period === period) return true;
                if (segment.periods && segment.periods.indexOf(period) >= 0) return true;
                if (period === 'eveningOrNight' && night === true && (segment.period === 'night' || segment.night === true)) return true;
                if (period === 'eveningOrNight' && night === false && segment.period === 'evening') return true;
                return false;
            });
            if (matches.length === 1) return { status: 'ok', terrain: travelTerrain(matches[0].terrain).id };
            if (matches.length > 1) return { status: 'needs-context', needs: ['segment'], reason: 'multiple-route-segments' };
            return { status: 'needs-context', needs: ['terrain'], reason: 'route-segment-not-marked' };
        }
        if (input.column !== undefined && TRAVEL_TERRAIN[input.column]) return { status: 'ok', terrain: TRAVEL_TERRAIN[input.column].id, assumed: 'column' };
        return { status: 'needs-context', needs: ['terrain'], reason: 'terrain-not-specified' };
    }

    function encounterSelectArticle(column, context, rng, opts) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        if (!TABLES[column]) throw new Error('Неизвестный столбец встречи: ' + column);
        var before = rng.log().length;
        if (opts.known) {
            if (!REGISTRY[opts.known]) throw new Error('Неизвестная известная встреча: ' + opts.known);
            return {
                status: 'known', column: column, sum: null, dice: null,
                selected: opts.known, candidates: [opts.known], needs: [], resolution: null,
                resume: null, rolls: [], rng: false, source: 'Известная местная встреча'
            };
        }
        var resume = opts.resume || null;
        var dice;
        if (resume && resume.dice) {
            dice = resume.dice.slice();
            assertFace(dice[0], 6);
            assertFace(dice[1], 6);
        } else if (opts.dice) {
            if (!Array.isArray(opts.dice) || opts.dice.length !== 2) throw new Error('dice должен содержать две грани');
            dice = [opts.dice[0], opts.dice[1]];
            assertFace(dice[0], 6);
            assertFace(dice[1], 6);
        } else {
            dice = [rng.d6('2к6 таблицы встреч'), rng.d6('2к6 таблицы встреч')];
        }
        var sum = dice[0] + dice[1];
        var resolution = resolveCell(column, sum, context, rng, null, resume);
        var out = {
            status: resolution.status,
            column: column,
            sum: sum,
            dice: dice,
            cellKind: resolution.cellKind,
            selected: resolution.selected,
            candidates: resolution.candidates,
            excluded: resolution.excluded,
            needs: resolution.needs,
            replacement: resolution.replacement,
            resolution: resolution,
            rolls: resolution.rolls.slice(),
            resume: {
                dice: dice.slice(),
                cellRoll: null,
                replacementRoll: null
            },
            rng: rng.log().length > before,
            source: 'Таблицы случайных встреч в Дикой Местности'
        };
        resolution.rolls.forEach(function (roll) {
            if (roll.purpose === 'ячейка') out.resume.cellRoll = roll.face;
            if (roll.purpose === 'замена') out.resume.replacementRoll = roll.face;
        });
        return out;
    }

    function encounterPart(key, label, count, creatureId, category, extra) {
        return Object.assign({
            key: key,
            label: label,
            count: count,
            creatureId: creatureId || null,
            category: category || 'rankAndFile',
            includedInTotal: true
        }, extra || {});
    }

    function encounterPartTotal(parts, includedOnly) {
        return parts.reduce(function (s, p) {
            if (includedOnly && p.includedInTotal === false) return s;
            return s + p.count;
        }, 0);
    }

    function encounterRecord(id) {
        if (!REGISTRY[id]) throw new Error('Неизвестная статья Приложения I: ' + id);
        return REGISTRY[id];
    }

    function encounterKnownPartyResult(articleId, opts) {
        var parts = opts.parts || opts.roles || (opts.knownParty && (opts.knownParty.parts || opts.knownParty.roles));
        if (!parts) throw new Error('Нужен известный состав отряда');
        var roles = parts.map(function (part) {
            if (!part || part.count === undefined) throw new Error('Роль должна указывать count');
            ii5Whole(part.count, part.label || part.key || 'Численность роли', true);
            return Object.assign({}, part);
        });
        return {
            status: 'resolved',
            kind: 'known',
            articleId: articleId,
            total: encounterPartTotal(roles, true),
            allTotal: encounterPartTotal(roles, false),
            parts: roles,
            party: opts.knownParty || null,
            rolls: [],
            rng: false,
            source: 'Известный или введённый вручную отряд'
        };
    }

    function encounterPopulationInLair(opts) {
        opts = opts || {};
        if (opts.location !== undefined) return opts.location === 'lair';
        return opts.inLair === true || Boolean(opts.context && opts.context.lair === true);
    }

    // One source of bounds for generation, pending decisions, resumption and UI.
    // Actual known inhabitants and explicit corrections are not new populations.
    function encounterPopulationDecision(articleId, opts) {
        opts = opts || {};
        var record = encounterRecord(articleId);
        var known = opts.knownPopulation === true;
        var inLair = encounterPopulationInLair(opts);
        // An outside encounter's size is not a fallback for an unknown lair.
        var model = inLair ? record.lairNumber : record.number;
        if (articleId === 'ghost') model = opts.context?.graveyard || opts.context?.massDeath ? approximate(2,12) : fixed(1);
        if (articleId === 'lycanthrope' || articleId.startsWith('lycanthrope-')) model = REGISTRY.lycanthrope.number;
        if (articleId === 'centaur') model = inLair ? approximate(4,24) : approximate(1,6);
        if (articleId === 'griffin') model = inLair ? approximate(2,6) : approximate(1,3);
        if (articleId === 'trau') model = approximate(1,3);
        if (articleId === 'roc') model = approximate(1,4);
        if (articleId === 'ogre') model = OGRE_POPULATIONS[inLair ? 'lair' : 'outside'];
        if (articleId === 'tengu') model = TENGU_POPULATIONS[inLair ? 'city' : 'patrol'];
        var min = known ? 0 : (model && model.min !== undefined ? model.min : 1);
        var max = known ? null : (model && model.max !== undefined ? model.max : null);
        if (!known && model && model.kind === 'fixed') min = max = model.value;
        return {
            id: 'total', label: known ? 'Известная численность' : 'Новая численность',
            kind: 'count', min: min, max: max,
            note: known ? 'Фактические силы с учётом изменений в игре' : ('По статье: ' + record.name + (inLair ? ', в логове' : ', встреча')),
            source: record.source
        };
    }

    function encounterReadPopulation(value, spec) {
        if (!isWholeNumber(value) || value < spec.min || (spec.max !== null && value > spec.max)) {
            var message = spec.label + ': нужно целое ' + spec.min + '–' + (spec.max === null ? '…' : spec.max);
            var error = new Error(message);
            error.code = 'population-out-of-range';
            error.issues = [{ code: error.code, id: spec.id, min: spec.min, max: spec.max, value: value, message: message }];
            throw error;
        }
        return value;
    }

    function encounterHumanParts(group) {
        var parts = [];
        if (group.type === 'civilians') {
            if (group.kind === 'merchants') {
                if (group.merchants) parts.push(encounterPart('merchants', 'Купцы', group.merchants, 'human', 'rankAndFile'));
                if (group.guards) parts.push(encounterPart('guards', 'Охрана', group.guards, 'human-soldiers', 'subordinates'));
            } else if (group.kind === 'caravan') {
                if (group.wagons) parts.push(encounterPart('wagons', 'Повозки', group.wagons, null, 'mounts', { includedInTotal: false }));
                if (group.guards) parts.push(encounterPart('guards', 'Охрана', group.guards, 'human-soldiers', 'subordinates'));
            } else {
                if (group.peasants) parts.push(encounterPart('peasants', 'Крестьяне', group.peasants, 'human-peasants', 'rankAndFile'));
            }
            return parts;
        }
        if (group.type === 'spellcaster') {
            parts.push(encounterPart('spellcaster', 'Заклинатель', 1, 'human-spellcaster', 'leaders'));
            if (group.companions) parts.push(encounterPart('companions', 'Спутники', group.companions, 'human', 'allies'));
            return parts;
        }
        if (group.type === 'human') {
            parts.push(encounterPart('human', group.occupation || 'Человек', group.total || 1, 'human', 'rankAndFile'));
            return parts;
        }
        if (group.cavalry) parts.push(encounterPart('cavalry', 'Конница', group.cavalry, 'human-soldiers', 'rankAndFile'));
        if (group.infantry) parts.push(encounterPart('infantry', 'Пехота', group.infantry, 'human-soldiers', 'rankAndFile'));
        return parts;
    }

    function civilianGeneration(articleId,civ) {
        const parts = encounterHumanParts(civ);
        const result = {status:'resolved',kind:'human',articleId,civilians:civ,parts,
            total:encounterPartTotal(parts,true),rolls:civ.rolls,rng:true,source:civ.source};
        if (civ.guardGroup?.status === 'needs-composition-choice') {
            const [min,max] = civ.guardGroup.allowedInfantry;
            result.status = 'needs-decision';
            result.needs = [{id:'infantry',label:'Пешая охрана',kind:'count',min,max}];
            result.partial = {kind:'civilian-guard',articleId,civ};
        }
        return result;
    }

    function encounterHumanGenerate(articleId, opts, rng) {
        var record = encounterRecord(articleId);
        var label = record.name;
        if (articleId === 'human-soldiers' || articleId === 'human-bandits') {
            var groupOptions = {
                terrain: HUMAN_TABLES.composition[opts.terrain] ? opts.terrain : terrainForColumn(opts.terrain),
                context: opts.context || {},
                total: opts.total,
                kind: articleId === 'human-bandits' ? 'bandits' : 'soldiers'
            };
            var group = opts.equip === false ? createGroup(groupOptions, rng) : generateGroup(groupOptions, rng);
            var parts = encounterHumanParts(group);
            var result = {
                status: group.status === 'resolved' ? 'resolved' : 'needs-decision',
                kind: 'human',
                articleId: articleId,
                group: group,
                total: group.total,
                parts: parts,
                rolls: group.rolls || [],
                rng: true,
                source: group.source || record.source
            };
            if (group.status !== 'resolved') {
                result.partial = { kind: 'human-group', articleId: articleId, group: group, options: groupOptions, equip: opts.equip !== false };
                result.needs = [{ id: 'infantry', kind: 'count', min: group.allowedInfantry ? group.allowedInfantry[0] : null, max: group.allowedInfantry ? group.allowedInfantry[1] : null, note: 'Выберите целое число пехоты; броски состава сохраняются' }];
            }
            return result;
        }
        if (articleId === 'human-peasants' || articleId === 'human-caravan') {
            var civOpts = {
                kind: articleId === 'human-caravan' ? 'caravan' : (opts.civilianKind || opts.kind),
                terrain: HUMAN_TABLES.composition[opts.terrain] ? opts.terrain : terrainForColumn(opts.terrain),
                context: opts.context,
                total: opts.total,
                previous: opts.civilianKnown || null
            };
            if (civOpts.kind === undefined && opts.total !== undefined) {
                var fitKinds = ['peasants', 'caravan', 'merchants'].filter(function (k) { return civilianTotalFits(k, opts.total); });
                if (!fitKinds.length) throw new Error('Численность ' + opts.total + ' не подходит мирным жителям: крестьяне и обоз — 10–60 кратно 10, купцы с охраной — 2–12.');
                if (fitKinds.length > 1) throw new Error('Численность ' + opts.total + ' подходит нескольким видам мирных жителей. Укажите вид («Крестьяне» или «Обоз»); купцы с охраной (2–12) задаются исправлением уже существующей встречи. Либо оставьте поле численности пустым — вид определит 2к6.');
                civOpts.kind = fitKinds[0];
            }
            if (civOpts.kind === 'merchants' && opts.total !== undefined && opts.merchants === undefined) {
                var prevMerchants = civOpts.previous && civOpts.previous.kind === 'merchants' ? civOpts.previous : null;
                var splitKnown = prevMerchants && isWholeNumber(prevMerchants.merchants) && isWholeNumber(prevMerchants.guards) &&
                    ((opts.total - prevMerchants.merchants >= 1 && opts.total - prevMerchants.merchants <= 6) ||
                     (opts.total - prevMerchants.guards >= 1 && opts.total - prevMerchants.guards <= 6));
                if (!splitKnown) {
                    var minMerchants = Math.max(1, opts.total - 6), maxMerchants = Math.min(6, opts.total - 1);
                    if (minMerchants !== maxMerchants) {
                        return {
                            status: 'needs-decision', kind: 'human', articleId: articleId,
                            needs: [{ id: 'merchants', kind: 'count', min: minMerchants, max: maxMerchants, label: 'Купцов (остальные — охрана)' }],
                            partial: { kind: 'civilian', articleId: articleId, options: Object.assign({}, opts, { civilianKind: 'merchants' }) },
                            rolls: [], rng: false, source: record.source
                        };
                    }
                    civOpts.merchants = minMerchants;
                }
            }
            var civ = rollCivilians(civOpts, rng);
            return civilianGeneration(articleId, civ);
        }
        if (articleId === 'human-spellcaster') {
            var caster = rollSpellcaster(opts, rng);
            var casterParts = encounterHumanParts(caster);
            return {
                status: 'resolved',
                kind: 'human',
                articleId: articleId,
                spellcaster: caster,
                total: 1 + (caster.companions || 0),
                parts: casterParts,
                refereeSelection: true,
                rolls: caster.rolls || [],
                rng: true,
                source: caster.source || record.source
            };
        }
        if (articleId === 'human' || articleId.indexOf('human-') === 0) {
            if (opts.total === undefined) {
                return {
                    status: 'needs-decision',
                    kind: 'human',
                    articleId: articleId,
                    needs: [{ id: 'total', kind: 'count', min: 1, max: null, note: 'Численность людской группы задаёт Рефери' }],
                    partial: { kind: 'total', articleId: articleId },
                    rng: false,
                    source: record.source
                };
            }
            var total = ii5Whole(opts.total, 'Численность людей');
            var card = humanCard({ occupation: articleId === 'human' ? (opts.occupation || 'решение Рефери') : label, intentions: opts.intentions });
            var parts = [encounterPart('human', label, total, articleId, 'rankAndFile')];
            return { status: 'resolved', kind: 'human', articleId: articleId, human: card, total: total, parts: parts, rolls: [], rng: false, source: card.source };
        }
        throw new Error('Нет людской процедуры для статьи: ' + articleId);
    }

    // Число из формы включает командиров, союзников и подчинённых.
    // Перебираем допустимые составы без бросков и без изменения известных ролей.
    // Ограничения ролей из opts.fae (числа, нули, логические признаки) обязательны для любого варианта.
    const FAE_ROLE_KEYS = ['kind','rankAndFile','masters','lords','ogres','trau','lairOgres','lairTrau','king','alliedSpellcaster','rankPerLord'];
    function knownFaeCompositions(id, opts) {
        const choices = [], total = opts.total, home = opts.location === 'lair';
        function add(kind, rank, extra = {}) {
            const row = {kind,rankAndFile:rank,...extra};
            const fits = FAE_ROLE_KEYS.every(function (k) {
                const wanted = opts[k];
                if (wanted === undefined) return true;
                const actual = row[k] === undefined ? (typeof wanted === 'boolean' ? false : 0) : row[k];
                return wanted === actual;
            });
            if (fits) choices.push(row);
        }
        if (id === 'dwarf') {
            if (total <= 6) add('hunt',total);
            if (total >= 2 && total <= 11) add('noble-hunt',total-1,{masters:1});
            if (total >= 11 && total <= 21) add('watch',total-1,{masters:1});
            if (total % 6 === 0 && total <= 36) add('guard',total*5/6,{masters:total/6});
            for (let lords=1;lords<=6;lords++) {
                if (lords<=3 && total===202*lords) add('army',lords*200,{lords,masters:lords});
                if (total===202*lords+1) add('great-army',lords*200,{lords,masters:lords,king:true});
            }
        } else {
            if (!home) {
                if (total<=3) add('hunt-one',total);
                if (total<=10) add('hunt-many',total);
                for (let lords=1;lords<=3;lords++) for (let ogres=1;ogres<=3;ogres++) {
                    const rank = total-lords-ogres;
                    if (rank>=11 && rank<=20) add('noble-hunt',rank,{lords,ogres});
                }
            }
            for (let lords=1;lords<=13;lords++) for (const alliedSpellcaster of [false,true]) {
                const remaining = total-lords-Number(alliedSpellcaster);
                for (const kind of ['small-raid','large-raid','royal-army']) {
                    const small = kind==='small-raid', large = kind==='large-raid';
                    if (small ? lords>6 : large ? lords>10 : lords<2) continue;
                    // Король возможен в большом набеге и королевском войске. Пока его
                    // присутствие не задано, проверяем оба варианта.
                    const kings = small ? [false] : (opts.king === undefined ? [false, true] : [Boolean(opts.king)]);
                    for (const king of kings) {
                        const min = home ? 1 : small ? lords : large ? 11 : 2;
                        const max = home ? 6 : small ? lords : large ? 20 : 12;
                        for (let ogres=min;ogres<=max;ogres++) {
                            const available = remaining-Number(king)-ogres;
                            const trau = home ? 2 : small ? 0 : large ? lords : available-50*lords;
                            const rank = available-trau;
                            if (small && (rank%lords || rank<lords || rank>10*lords)) continue;
                            if (large && rank!==20*lords) continue;
                            if (!small && !large && (rank!==50*lords || trau<2 || trau>20)) continue;
                            add(kind,rank,{lords,king,alliedSpellcaster,...(small?{rankPerLord:rank/lords}:{}),
                                ...(home?{lairOgres:ogres,lairTrau:trau}:{ogres,trau})});
                        }
                    }
                }
            }
        }
        // Разные виды отряда с одинаковым набором ролей дают тот же отряд: оставляем
        // один вариант, предпочитая дозор (у него своя пометка о подкреплении).
        const chosen = new Map();
        for (const row of choices) {
            const signature = FAE_ROLE_KEYS.filter(function (k) { return k !== 'kind'; })
                .map(function (k) { return row[k] === undefined ? 0 : row[k]; }).join('|');
            if (!chosen.has(signature) || row.kind === 'watch') chosen.set(signature, row);
        }
        return Array.from(chosen.values());
    }

    function faeCompositionLabel(row) {
        const names = {'hunt-one':'Охота','hunt-many':'Охота',hunt:'Охота','noble-hunt':'Знатная охота',
            watch:'Дозор',guard:'Стража',army:'Войско','great-army':'Великое войско',
            'small-raid':'Малый набег','large-raid':'Большой набег','royal-army':'Королевское войско'};
        const roles = {rankAndFile:'рядовых',masters:'мастеров',lords:'владык',ogres:'огров',lairOgres:'огров',trau:'трау',lairTrau:'трау'};
        return [names[row.kind],...Object.keys(roles).filter(k=>row[k]).map(k=>roles[k]+' '+row[k]),
            row.king && 'король',row.alliedSpellcaster && 'Заклинатель'].filter(Boolean).join(' · ');
    }

    function encounterFaeGenerate(articleId, opts, rng) {
        var faeOpts = Object.assign({}, opts.fae || {});
        if (opts.total !== undefined) faeOpts.total = opts.total;
        if (opts.location !== undefined) faeOpts.location = opts.location;
        if (opts.kind !== undefined) faeOpts.kind = opts.kind;
        if (opts.opponents !== undefined) faeOpts.opponents = opts.opponents;
        if (opts.decisions !== undefined) faeOpts.decisions = opts.decisions;
        if (articleId === 'goblin' && faeOpts.location === 'lair' && faeOpts.population === undefined && opts.total !== undefined) {
            faeOpts.population = ii5Whole(opts.total, 'Население логова');
        }
        if (opts.total !== undefined && ['dwarf','troll'].includes(articleId)) {
            const choices = knownFaeCompositions(articleId,faeOpts);
            if (!choices.length) throw Error('Нет состава по статье для общей численности ' + opts.total + ' с учётом командиров и сопровождающих.');
            const labels = choices.map(faeCompositionLabel);
            const selected = opts.decisions?.composition;
            if (selected === undefined && choices.length>1 && !['hunt','hunt-one','hunt-many'].includes(choices[0].kind)) {
                return {status:'needs-decision',kind:'fae',articleId,total:opts.total,
                    needs:[{id:'composition',label:'Состав отряда',options:labels}],
                    partial:{kind:'composition',articleId,options:opts},rolls:[],rng:false};
            }
            const choice = choices[selected === undefined ? 0 : labels.indexOf(selected)];
            if (!choice) throw Error('Выберите допустимый состав отряда.');
            Object.assign(faeOpts,choice);
        }
        var state = faeStartParty(articleId, faeOpts, rng);
        var partial = { kind: 'fae', articleId: articleId, state: state };
        if (state.status === 'needs-decision') {
            return {
                status: 'needs-decision',
                kind: 'fae',
                articleId: articleId,
                state: state,
                needs: state.decisions || [],
                partial: partial,
                rolls: state.rolls || [],
                rng: true,
                source: state.source
            };
        }
        if (state.status === 'invalid') {
            return { status: 'referee', kind: 'fae', articleId: articleId, state: state, issues: state.issues || [], rng: false, source: state.source };
        }
        var party = faeFinishParty(state, opts.decisions || {});
        if (party.status === 'needs-decision') {
            return {
                status: 'needs-decision',
                kind: 'fae',
                articleId: articleId,
                state: state,
                party: party,
                needs: party.missing || state.decisions || [],
                partial: partial,
                rolls: state.rolls || [],
                rng: true,
                source: state.source
            };
        }
        if (party.status === 'invalid') {
            return { status: 'referee', kind: 'fae', articleId: articleId, state: state, party: party, issues: party.issues || [], rng: false, source: state.source };
        }
        return {
            status: 'resolved',
            kind: 'fae',
            articleId: articleId,
            party: party,
            total: party.total,
            allTotal: party.parts.reduce(function (s, p) { return s + p.count; }, 0),
            parts: party.parts,
            rolls: state.rolls || [],
            rng: true,
            source: state.source
        };
    }

    function encounterDragonGenerate(articleId, opts, rng) {
        var dragon = createDragonForEncounter(articleId, opts, rng);
        if (dragon.status === 'needs-age-step') {
            return {
                status: 'needs-decision',
                kind: 'dragon',
                articleId: articleId,
                dragon: dragon,
                needs: [{ id: 'ageStep', kind: 'count', min: dragon.ageStepRange[0], max: dragon.ageStepRange[1], note: 'Возрастную ступень выбирает Рефери в выпавшем диапазоне' }],
                partial: { kind: 'dragon', articleId: articleId, ageCategory: dragon.ageCategory, options: opts },
                rolls: dragon.rolls || [],
                rng: true,
                source: dragon.source
            };
        }
        return encounterDragonResolved(articleId, dragon);
    }

    function encounterDragonResolved(articleId, dragon, opts) {
        return {
            status: 'resolved',
            kind: 'dragon',
            articleId: articleId,
            dragon: dragon,
            total: 1,
            allTotal: 1,
            parts: [encounterPart('dragon', dragon.ageName ? 'Вирм (' + dragon.ageName + ')' : 'Вирм', 1, articleId, 'leaders', { dragon: dragon })],
            rolls: dragon.rolls || [],
            rng: true,
            source: dragon.source
        };
    }

    function encounterVariantSpecial(articleId, opts, rng) {
        var match;
        if ((match = /^lycanthrope-(human|wolf|bear|lion)$/.exec(articleId))) {
            var form = match[1];
            var lycan = bestiaryLycanthrope({ form: form, silver: opts.silver, crafted: opts.crafted, magic: opts.magic });
            return { id: articleId, kind: 'lycanthrope', result: lycan, form: form, number: REGISTRY[articleId].number };
        }
        if ((match = /^unicorn-(horse|ktesias|oryx)$/.exec(articleId))) {
            return { id: articleId, kind: 'unicorn', result: bestiaryUnicorn({ variant: match[1] }) };
        }
        if (articleId === 'unicorn') {
            return { id: articleId, kind: 'unicorn', result: bestiaryUnicorn({ variant: opts.variant || 'horse' }) };
        }
        if ((match = /^sea-serpent-(small|common|giant)$/.exec(articleId))) {
            return { id: articleId, kind: 'sea-serpent', result: bestiarySeaSerpent({ encounterResult: articleId, affiliation: opts.affiliation }, rng) };
        }
        if (articleId === 'roc-female' || articleId === 'roc-male') {
            return { id: articleId, kind: 'roc', result: rocEncounter({ sex: articleId === 'roc-female' ? 'female' : 'male', terrain: opts.terrain }) };
        }
        return null;
    }

    function encounterSpecialTotal(articleId, result, opts) {
        var record = encounterRecord(articleId);
        if (opts.total !== undefined) return encounterReadPopulation(opts.total, encounterPopulationDecision(articleId, opts));
        if (articleId === 'griffin') return result.number;
        if (result && result.count !== undefined) return ii5Whole(result.count, 'Численность');
        if (result && result.total !== undefined && isWholeNumber(result.total)) return result.total;
        if (result && result.parts) return encounterPartTotal(result.parts, true);
        if (record.number.kind === 'fixed') return record.number.value;
        return null;
    }

    function encounterHome(articleId,opts,rng) {
        const before = rng.log().length;
        const params = {lairKind:opts.lairKind};
        if (articleId === 'djinn' && opts.total !== undefined) {
            if (opts.total>11 || (opts.lairKind==='cave' && opts.total>3) || (opts.lairKind==='castle' && opts.total<2))
                throw Error('В пещере 1–3 джинна, в замке 2–11 с повелителем.');
            if (!params.lairKind) {
                if (opts.total===1) params.lairKind = 'cave';
                else if (opts.total>3) params.lairKind = 'castle';
                else {
                    const sum = rng.d2d6('2к6 вида логова джинна');
                    params.lairKind = sum>=4 && sum<=5 ? 'castle' : 'cave';
                }
            }
            if (params.lairKind === 'cave') params.djinn = opts.total;
            else params.ordinaryDjinn = opts.total-1;
        }
        if (articleId === 'centaur' && opts.total !== undefined) {
            const options = [];
            for (let men=1;men<=6;men++) for (let children=1;children<=6;children++) {
                const women = opts.total-men-children;
                if (women>=2 && women<=12) options.push({men,women,children});
            }
            const labels = options.map(o=>'Мужчин '+o.men+', женщин '+o.women+', детей '+o.children);
            if (!labels.length) throw Error('В стойбище от 4 до 24 кентавров.');
            if (!opts.decisions?.household && labels.length>1)
                return {status:'needs-decision',kind:'special',articleId,needs:[{id:'household',label:'Состав стойбища',options:labels}],
                    partial:{kind:'household',articleId,options:opts},rng:false};
            const choice = options[labels.length===1 ? 0 : labels.indexOf(opts.decisions.household)];
            if (!choice) throw Error('Выберите состав стойбища.');
            Object.assign(params,choice);
        }
        const home = lairSpecialPopulation(articleId,params,rng);
        const rolls = rng.log().slice(before);
        return finishEncounterHome(articleId,home,rolls,opts.decisions || {});
    }

    function finishEncounterHome(articleId,home,rolls,decisions) {
        if (home.decisions.length) {
            const spec = home.decisions[0];
            if (decisions[spec.id] === undefined)
                return {status:'needs-decision',kind:'special',articleId,needs:home.decisions,rolls,
                    partial:{kind:'home',articleId,home,rolls},rng:!!rolls.length};
            home = lairClone(home);
            home.roles[0].count = encounterReadPopulation(decisions[spec.id],spec);
            home.population = lairPopulation(home.roles,{source:'djinn-castle'});
            home.hoardCount = home.roles[0].count+1;
            home.decisions = [];
        }
        const parts = home.roles.map(p=>({...p,includedInTotal:p.key!=='satyrs'}));
        return {status:'resolved',kind:'special',articleId,home,parts,total:encounterPartTotal(parts,true),
            allTotal:encounterPartTotal(parts,false),rolls,rng:!!rolls.length,source:REGISTRY[articleId].source};
    }

    const chickStages = {10:['newborn','Новорождённые'],11:['fledged','Оперившиеся'],12:['grown','Подросшие']};
    const ROC_STAGE_LABELS = {'Новорождённые птенцы':'newborn','Оперившиеся птенцы':'fledged','Подросшие птенцы':'grown',
        newborn:'newborn', fledged:'fledged', grown:'grown'};

    function rocAdult(sex) {
        return {sex:sex, wounds:rocWounds('adult', sex, 100)};
    }

    // Семья руха: участники — взрослые и птенцы, яйца кладки в численность не входят.
    // Известные факты сохраняются; для новых неизвестных данных нужен бросок или решение Рефери.
    function rocFamilyByTotal(total, opts, rng) {
        if (!Number.isSafeInteger(total) || total < 1 || total > 4)
            throw new Error('Рух: численность семьи — от 1 до 4 (взрослые и птенцы; яйца не считаются); указано ' + total + '.');
        const known = opts.rocKnown && Array.isArray(opts.rocKnown.adults) ? ii5Clone(opts.rocKnown) : null;
        if (known) {
            for (const key of ['pendingNewborns','pendingFledged','pendingGrown']) delete known[key];
            const adults = known.adults || [], chicks = known.chicks || [];
            const stage = (chickStages[known.roll] || [])[0] || (chicks[0] && chicks[0].stage);
            if (adults.length === 0) {
                // Результат 12: 1–2 подросших птенца без взрослых.
                if (total < 1 || total > 2)
                    throw new Error('Рух: выпавшая семья — 1–2 подросших птенца без взрослых (результат 12); численность ' + total + ' несовместима.');
                const result = Object.assign({}, known, {adults:[], chicks:chicks.slice(0, total)});
                for (let i = result.chicks.length; i < total; i++) result.chicks.push(rocChick(stage || 'grown', rng));
                return result;
            }
            if (adults.length === 2) {
                if (known.roll >= 10 || stage) {
                    const expected = total - 2;
                    if (expected < 1 || expected > 2)
                        throw new Error('Рух: выпавшая семья — пара и 1–2 птенца (3–4 участника); численность ' + total + ' несовместима.');
                    const result = Object.assign({}, known, {adults:adults, chicks:chicks.slice(0, expected)});
                    for (let i = result.chicks.length; i < expected; i++) result.chicks.push(rocChick(stage, rng));
                    return result;
                }
                // Пара с кладкой (2к6 8–9): участников только двое, яйца не считаются.
                if (total !== 2)
                    throw new Error('Рух: выпавшая семья — пара с кладкой (2 участника; яйца не считаются); численность ' + total + ' несовместима.');
                return Object.assign({}, known, {adults:adults, chicks:[]});
            }
            if (total !== 1)
                throw new Error('Рух: выпавшая встреча — одиночная птица (1 участник); численность ' + total + ' несовместима — начните встречу с семьёй (2к6 8–12).');
            return Object.assign({}, known, {adults:adults.slice(0, 1), chicks:[], eggs:[]});
        }
        // Семья ещё не определена: известна только общая численность.
        const result = {id:'roc', terrain:opts.terrain || 'other', adults:[], eggs:[], chicks:[], combatants:[],
            treasure:null, source:'Приложение I. Рух', fromTotal:true};
        if (total === 1) {
            result.adults.push(rocAdult(opts.sex || rocSex(rng)));
            return result;
        }
        if (total === 2) {
            result.adults.push(rocAdult('female'), rocAdult('male'));
            const eggCount = opts.eggs !== undefined ? opts.eggs : rng.d3('к3 яиц');
            for (let e = 0; e < eggCount; e++) result.eggs.push({stage:'egg', combatant:false});
            return result;
        }
        const stageDecision = opts.decisions && opts.decisions.rocStage;
        const age = ROC_STAGE_LABELS[stageDecision];
        if (!age) {
            return {status:'needs-decision', needs:[{id:'rocStage', label:'Возраст птенцов руха',
                options:['Новорождённые птенцы','Оперившиеся птенцы','Подросшие птенцы']}]};
        }
        result.adults.push(rocAdult('female'), rocAdult('male'));
        for (let i = 0; i < total - 2; i++) result.chicks.push(rocChick(age, rng));
        return result;
    }

    function finishRoc(result,rolls,decisions,rng) {
        const stage = chickStages[result.roll];
        if (stage && !result.chicks.length) {
            const [age,label] = stage;
            const spec = {id:'chicks',kind:'count',label:label+' птенцы',min:1,max:2};
            if (decisions.chicks === undefined)
                return {status:'needs-decision',kind:'special',articleId:'roc',result,rolls,needs:[spec],
                    partial:{kind:'roc',articleId:'roc',result,rolls},rng:true};
            const count = encounterReadPopulation(decisions.chicks,spec);
            const before = rng.log().length;
            result = ii5Clone(result);
            for (const k of ['pendingNewborns','pendingFledged','pendingGrown']) delete result[k];
            for (let i=0;i<count;i++) result.chicks.push(rocChick(age,rng));
            rolls = rolls.concat(rng.log().slice(before));
        }
        result.combatants = result.adults.concat(result.chicks);
        const parts = result.combatants.map((bird,i)=>{
            const age = bird.stage ? ({newborn:'Новорождённый птенец',fledged:'Оперившийся птенец',grown:'Подросший птенец'})[bird.stage] : 'Взрослая птица';
            return encounterPart('roc-'+i,age+' ('+(bird.sex==='male'?'самец':'самка')+', ранения '+bird.wounds+')',
                1,'roc-'+bird.sex,'rankAndFile');
        });
        return {status:'resolved',kind:'special',articleId:'roc',result,parts,total:parts.length,
            allTotal:parts.length,rolls,rng:!!rolls.length,source:result.source};
    }

    function encounterSpecialGenerate(articleId, opts, rng) {
        var handler = BESTIARY_SPECIAL[articleId];
        if (!handler) throw new Error('Нет особой процедуры для статьи: ' + articleId);
        var before = rng.log ? rng.log().length : 0;
        const inside = encounterPopulationInLair(opts);
        if (articleId === 'ifrit' && !inside) opts = {...opts,trapped:false};
        if (articleId === 'griffin') opts = {...opts,nest:opts.nest ?? inside};
        if (articleId === 'djinn') {
            const count = opts.total ?? (rng.d6('Численность джиннов')===1 ? rng.d6('к6 джиннов') : 1);
            opts = {...opts,count,vessel:count===1 && rng.d2d6('Заточение в сосуде')>=7};
        }
        if (articleId === 'ogre' && opts.total !== undefined) opts = {...opts,number:opts.total};
        if (articleId === 'trau' && opts.total !== undefined) opts = {...opts, count:opts.total};
        if (articleId === 'roc') {
            // Известная численность сопоставляется с уже выпавшей семьёй, а не перебрасывается.
            var rocResult = opts.total !== undefined ? rocFamilyByTotal(opts.total, opts, rng) : bestiarySpecial('roc', opts, rng);
            if (rocResult.status === 'needs-decision') {
                return {status:'needs-decision', kind:'special', articleId:'roc', needs:rocResult.needs,
                    partial:{kind:'roc-family', articleId:'roc', options:opts, total:opts.total, known:opts.rocKnown || null},
                    rolls:rng.log ? rng.log().slice(before) : [], rng:false, source:'Приложение I. Рух'};
            }
            return finishRoc(rocResult,rng.log().slice(before),opts.decisions || {},rng);
        }
        var result = bestiarySpecial(articleId, opts, rng);
        if (articleId === 'djinn') Object.assign(result,{count:opts.count,vessel:opts.vessel});
        if (articleId === 'trau' && result.count === 3)
            result.wounds = {kind:'text', text:'взрослые (2) — 12, детёныш (1) — 9'};
        var rolls = rng.log ? rng.log().slice(before) : [];
        if (result.status === 'needs-decision' || result.status === 'needs-context' || result.status === 'needs-form' || result.status === 'needs-age-step') {
            return {
                status: 'needs-decision',
                kind: 'special',
                articleId: articleId,
                result: result,
                needs: result.forms || result.needs || [],
                partial: { kind: 'special', articleId: articleId, result: result, options: opts, rolls: rolls },
                rolls: rolls,
                rng: rolls.length > 0,
                source: result.source
            };
        }
        if (result.status === 'part-of-party' || result.status === 'mount') {
            return { status: 'part-of-party', kind: 'special', articleId: articleId, result: result, total: null, parts: [], rolls: [], rng: false, source: result.source, note: result.note || 'Статья является частью другого отряда или скакуном' };
        }
        var total = encounterSpecialTotal(articleId, result, opts);
        if (total === null) {
            return {
                status: 'needs-decision',
                kind: 'special',
                articleId: articleId,
                result: result,
                needs: [encounterPopulationDecision(articleId, opts)],
                partial: { kind: 'special-total', articleId: articleId, result: result, options: opts, rolls: rolls },
                rolls: rolls,
                rng: rolls.length > 0,
                source: result.source
            };
        }
        var parts = result.parts ? result.parts.map(function (p) { return Object.assign({}, p); }) : [encounterPart(articleId, encounterRecord(articleId).name, total, articleId, 'rankAndFile')];
        return {
            status: 'resolved',
            kind: 'special',
            articleId: articleId,
            result: result,
            total: total,
            allTotal: encounterPartTotal(parts, false),
            parts: parts,
            rolls: rolls,
            rng: rolls.length > 0,
            source: result.source
        };
    }

    function encounterOrdinaryGenerate(articleId, opts, rng) {
        var record = encounterRecord(articleId);
        if (opts.total !== undefined) {
            var knownTotal = encounterReadPopulation(opts.total, encounterPopulationDecision(articleId, opts));
            return {
                status: 'resolved', kind: 'ordinary', articleId: articleId, record: record,
                total: knownTotal, allTotal: knownTotal,
                parts: [encounterPart(articleId, record.name, knownTotal, articleId, 'rankAndFile')],
                population: { total: knownTotal, known: true }, rolls: [], rng: false, source: record.source
            };
        }
        try {
            const model = encounterPopulationInLair(opts) && record.lairNumber || record.number;
            var rolled = rollPopulation(model, opts, rng);
            return {
                status: 'resolved', kind: 'ordinary', articleId: articleId, record: record,
                total: rolled.total, allTotal: rolled.total,
                parts: [encounterPart(articleId, record.name, rolled.total, articleId, 'rankAndFile')],
                population: rolled, rolls: rolled.rolls || [], rng: true, source: record.source
            };
        } catch (err) {
            if (err && err.name === 'RefereeDecision') {
                return {
                    status: 'needs-decision', kind: 'ordinary', articleId: articleId, record: record,
                    total: null, parts: [], needs: [encounterPopulationDecision(articleId, opts)],
                    partial: { kind: 'ordinary', articleId: articleId, options: opts },
                    message: err.message, detail: err.detail || null, rolls: [], rng: false, source: record.source
                };
            }
            throw err;
        }
    }

    function encounterGenerate(articleId, opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        if (encounterPopulationInLair(opts)) opts = {...opts, location:'lair', inLair:true};
        if (!articleId) throw new Error('Не указана статья встречи');
        var record = encounterRecord(articleId);
        if (opts.knownParty || opts.parts || opts.roles) return encounterKnownPartyResult(articleId, opts);
        // Validate before a species handler can consume any random numbers.
        if (opts.total !== undefined) encounterReadPopulation(opts.total, encounterPopulationDecision(articleId, opts));
        if (articleId === 'troll-lord' || articleId === 'troll-king') {
            return {
                status: 'part-of-party', kind: 'special', articleId: articleId, total: null, parts: [],
                note: 'Сословие троллей входит в отряд по статье «Тролль»; отдельная численность не создаётся',
                rolls: [], rng: false, source: record.source
            };
        }
        if (opts.inLair && ['centaur','djinn'].includes(articleId)) return encounterHome(articleId,opts,rng);
        if (articleId === 'centaur') {
            const count = opts.total ?? rng.d6('к6 мужчин-кентавров');
            return {status:'resolved',kind:'special',articleId,total:count,allTotal:count,
                parts:[encounterPart('men','Кентавры-мужчины',count,articleId)],source:record.source,rng:opts.total===undefined};
        }
        if (articleId === 'ghost' && (opts.context?.graveyard || opts.context?.massDeath) && opts.total === undefined)
            opts = {...opts,total:rng.d2d6('Призраки на кладбище или месте массовой гибели')};
        if (FAE_PEOPLE[articleId]) return encounterFaeGenerate(articleId, opts, rng);
        if (articleId === 'dragon' || articleId === 'dragon-great') return encounterDragonGenerate(articleId, opts, rng);
        if (articleId.indexOf('human') === 0) return encounterHumanGenerate(articleId, opts, rng);
        var beforeVariant = rng.log ? rng.log().length : 0;
        var variant = encounterVariantSpecial(articleId, opts, rng);
        if (variant) {
            var variantRolls = rng.log ? rng.log().slice(beforeVariant) : [];
            var total = opts.total !== undefined ? encounterReadPopulation(opts.total, encounterPopulationDecision(articleId, opts)) : null;
            if (total === null && record.number.kind === 'fixed') total = record.number.value;
            if (total === null) {
                return {
                    status: 'needs-decision', kind: 'variant', articleId: articleId, result: variant,
                    total: null, parts: [], needs: [encounterPopulationDecision(articleId, opts)],
                    partial: { kind: 'variant-total', articleId: articleId, result: variant, options: opts, rolls: variantRolls },
                    rolls: variantRolls, rng: variantRolls.length > 0, source: record.source
                };
            }
            return {
                status: 'resolved', kind: 'variant', articleId: articleId, result: variant,
                total: total, allTotal: total,
                parts: [encounterPart(articleId, record.name, total, articleId, 'rankAndFile')],
                rolls: variantRolls, rng: variantRolls.length > 0, source: record.source
            };
        }
        if (BESTIARY_SPECIAL[articleId]) return encounterSpecialGenerate(articleId, opts, rng);
        const ordinary = encounterOrdinaryGenerate(articleId, opts, rng);
        if (articleId === 'asrai' && ordinary.total === 12) ordinary.notice = 'Сначала замечен замок асраи на дне водоёма.';
        if (articleId === 'norggen' && rng.d2d6('Видимость семьи') >= 7)
            ordinary.notice = 'Виден только старейшина. Остальные скрываются поблизости.';
        return ordinary;
    }

    function encounterResumeGeneration(partial, decisions, rng) {
        if (!partial) throw new Error('Нет приостановленной генерации');
        decisions = decisions || {};
        rng = rng || createRollSource([]);
        if (partial.kind === 'household') return encounterHome(partial.articleId,{...partial.options,decisions},rng);
        if (partial.kind === 'home') return finishEncounterHome(partial.articleId,partial.home,partial.rolls,decisions);
        if (partial.kind === 'roc') return finishRoc(partial.result,partial.rolls,decisions,rng);
        if (partial.kind === 'roc-family') {
            return encounterSpecialGenerate('roc', Object.assign({}, partial.options, {
                total: partial.total, rocKnown: partial.known || null, decisions: decisions
            }), rng);
        }
        if (partial.kind === 'composition')
            return encounterFaeGenerate(partial.articleId,{...partial.options,decisions},rng);
        if (partial.kind === 'fae') {
            var party = faeFinishParty(partial.state, decisions);
            if (party.status === 'needs-decision') {
                return {
                    status: 'needs-decision', kind: 'fae', articleId: partial.articleId, state: partial.state,
                    party: party, needs: party.missing || partial.state.decisions || [], partial: partial,
                    rolls: partial.state.rolls || [], rng: false, source: partial.state.source
                };
            }
            if (party.status === 'invalid') {
                return { status: 'referee', kind: 'fae', articleId: partial.articleId, party: party, issues: party.issues || [], rng: false, source: partial.state.source };
            }
            return {
                status: 'resolved', kind: 'fae', articleId: partial.articleId, party: party,
                total: party.total, allTotal: party.parts.reduce(function (s, p) { return s + p.count; }, 0),
                parts: party.parts, rolls: partial.state.rolls || [], rng: false, source: partial.state.source
            };
        }
        if (partial.kind === 'civilian') {
            return encounterHumanGenerate(partial.articleId, Object.assign({}, partial.options, { merchants: decisions.merchants }), rng);
        }
        if (partial.kind === 'civilian-guard') {
            const civ = ii5Clone(partial.civ);
            if (decisions.infantry !== undefined) {
                civ.guardGroup = equipGroup(setComposition(civ.guardGroup,decisions.infantry),rng);
                civ.status = 'resolved';
            }
            return civilianGeneration(partial.articleId,civ);
        }
        if (partial.kind === 'human-group') {
            var group = partial.group;
            if (group.status === 'needs-composition-choice') {
                if (decisions.infantry === undefined) {
                    return {
                        status: 'needs-decision', kind: 'human', articleId: partial.articleId, group: group,
                        needs: [{ id: 'infantry', kind: 'count', min: group.allowedInfantry[0], max: group.allowedInfantry[1] }],
                        partial: partial, rng: false, source: group.source
                    };
                }
                group = setComposition(group, decisions.infantry);
                if (group.status !== 'resolved') {
                    return { status: 'referee', kind: 'human', articleId: partial.articleId, group: group, rng: false, source: group.source };
                }
            }
            if (partial.equip !== false && group.stage !== 'equipped') group = equipGroup(group, rng);
            return {
                status: 'resolved', kind: 'human', articleId: partial.articleId, group: group,
                total: group.total, parts: encounterHumanParts(group), rolls: group.rolls || [],
                rng: true, source: group.source
            };
        }
        if (partial.kind === 'dragon') {
            if (decisions.ageStep === undefined) {
                return {
                    status: 'needs-decision', kind: 'dragon', articleId: partial.articleId, dragon: partial.result || null,
                    needs: [{ id: 'ageStep', kind: 'count', min: partial.ageCategory ? DRAGON_AGES.filter(function (a) { return a.id === partial.ageCategory; })[0].stepMin : 1, max: partial.ageCategory ? DRAGON_AGES.filter(function (a) { return a.id === partial.ageCategory; })[0].stepMax : 34 }],
                    partial: partial, rng: false, source: 'Дракон (Вирм). Возраст'
                };
            }
            var dragon = createDragonForEncounter(partial.articleId, Object.assign({}, partial.options || {}, { ageStep: decisions.ageStep, ageCategory: partial.ageCategory }), rng);
            return encounterDragonResolved(partial.articleId, dragon);
        }
        if (partial.kind === 'ordinary' || partial.kind === 'special-total' || partial.kind === 'variant-total' || partial.kind === 'total') {
            var spec = encounterPopulationDecision(partial.articleId, partial.options || {});
            if (decisions.total === undefined) {
                return {
                    status: 'needs-decision', kind: partial.kind, articleId: partial.articleId, result: partial.result,
                    needs: [spec],
                    partial: partial, rolls: partial.rolls || [], rng: false, source: spec.source
                };
            }
            var total = encounterReadPopulation(decisions.total, spec);
            var record = encounterRecord(partial.articleId);
            var kind = partial.kind === 'special-total' ? 'special' : (partial.kind === 'variant-total' ? 'variant' : partial.kind);
            return {
                status: 'resolved', kind: kind, articleId: partial.articleId, record: record, result: partial.result,
                total: total, allTotal: total,
                parts: [encounterPart(partial.articleId, record.name, total, partial.articleId, 'rankAndFile')],
                rolls: partial.rolls || [], rng: false, source: (partial.result && partial.result.source) || record.source
            };
        }
        if (partial.kind === 'special') {
            if (decisions.form && partial.result && partial.result.status === 'needs-form') {
                var opts = Object.assign({}, partial.options || {}, { form: decisions.form });
                var result = bestiarySpecial(partial.articleId, opts, rng);
                var specialTotal = encounterSpecialTotal(partial.articleId, result, opts);
                if (specialTotal === null) {
                    return {
                        status: 'needs-decision', kind: 'special', articleId: partial.articleId, result: result,
                        needs: [encounterPopulationDecision(partial.articleId, opts)],
                        partial: { kind: 'special-total', articleId: partial.articleId, result: result, options: opts, rolls: partial.rolls || [] },
                        rng: false, source: result.source
                    };
                }
                return {
                    status: 'resolved', kind: 'special', articleId: partial.articleId, result: result,
                    total: specialTotal, allTotal: specialTotal,
                    parts: [encounterPart(partial.articleId, encounterRecord(partial.articleId).name, specialTotal, partial.articleId, 'rankAndFile')],
                    rolls: [], rng: false, source: result.source
                };
            }
            if (partial.result && partial.result.status === 'needs-form') {
                return {
                    status: 'needs-decision', kind: 'special', articleId: partial.articleId, result: partial.result,
                    needs: partial.result.forms || [],
                    partial: partial, rng: false, source: partial.result.source
                };
            }
            if (decisions.total !== undefined) {
                var knownSpecialTotal = encounterReadPopulation(decisions.total, encounterPopulationDecision(partial.articleId, partial.options || {}));
                return {
                    status: 'resolved', kind: 'special', articleId: partial.articleId, result: partial.result,
                    total: knownSpecialTotal, allTotal: knownSpecialTotal,
                    parts: [encounterPart(partial.articleId, encounterRecord(partial.articleId).name, knownSpecialTotal, partial.articleId, 'rankAndFile')],
                    rolls: partial.rolls || [], rng: false, source: partial.result && partial.result.source
                };
            }
            return {
                status: 'needs-decision', kind: 'special', articleId: partial.articleId, result: partial.result,
                needs: [encounterPopulationDecision(partial.articleId, partial.options || {})],
                partial: partial, rng: false, source: partial.result && partial.result.source
            };
        }
        throw new Error('Неизвестный вид приостановленной генерации: ' + partial.kind);
    }

    function encounterActivity(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        if (opts.known !== undefined) {
            var known = opts.known && opts.known.id ? opts.known : null;
            var key = known ? known.id : opts.known;
            var row = null;
            for (var i = 2; i <= 12; i++) {
                if (ACTIVITY_ROWS[i].id === key || ii5Lower(ACTIVITY_ROWS[i].label) === ii5Lower(key)) { row = ACTIVITY_ROWS[i]; break; }
            }
            if (!row) throw new Error('Неизвестное действие отряда: ' + opts.known);
            return {
                status: 'known', check: false, activity: row, sum: null, dice: null, rng: false,
                note: 'Действие известно; бросок не производится', source: 'Действия встреченного отряда'
            };
        }
        var dice;
        var sum;
        if (opts.dice) {
            if (!Array.isArray(opts.dice) || opts.dice.length !== 2) throw new Error('dice должен содержать две грани');
            assertFace(opts.dice[0], 6);
            assertFace(opts.dice[1], 6);
            dice = [opts.dice[0], opts.dice[1]];
            sum = dice[0] + dice[1];
        } else if (opts.sum !== undefined) {
            if (!isWholeNumber(opts.sum) || opts.sum < 2 || opts.sum > 12) throw new Error('Сумма действия должна быть 2–12');
            sum = opts.sum;
            dice = null;
        } else {
            dice = [rng.d6('2к6 действия отряда'), rng.d6('2к6 действия отряда')];
            sum = dice[0] + dice[1];
        }
        return {
            status: 'resolved', check: true, activity: ACTIVITY_ROWS[sum], sum: sum, dice: dice,
            rng: !opts.dice && opts.sum === undefined, note: 'Рефери толкует результат с учётом природы существа, намерений и местности',
            source: 'Действия встреченного отряда'
        };
    }
    // ---------- daily encounter procedure ----------

    function encounterDailyCheck(opts, rng) {
        opts = opts || {};
        rng = rng || createRollSource([]);
        if (opts.terrain !== undefined) travelTerrain(opts.terrain);
        if (opts.column !== undefined && !TABLES[opts.column]) throw new Error('Неизвестный столбец встречи: ' + opts.column);
        if (opts.route !== undefined && (!Array.isArray(opts.route) || !opts.route.length)) throw new Error('route должен быть непустым массивом');
        if (opts.route) opts.route.forEach(function (segment) { if (!segment || segment.terrain === undefined) throw new Error('Сегмент маршрута должен указывать местность'); travelTerrain(segment.terrain); });
        if (opts.periodTerrain) Object.keys(opts.periodTerrain).forEach(function (key) { travelTerrain(opts.periodTerrain[key]); });
        var period = opts.timePeriod !== undefined ? encounterValidatePeriod(opts.timePeriod) : null;
        var timeRoll = null;
        if (opts.timeRoll !== undefined) assertFace(opts.timeRoll, 6);
        if (opts.encounterRoll !== undefined) assertFace(opts.encounterRoll, 6);
        if (!period) {
            if (opts.timeRoll !== undefined) {
                timeRoll = opts.timeRoll;
            } else {
                timeRoll = rng.d6('время встречи');
            }
            period = encounterTimePeriod(timeRoll);
        }
        var night = opts.night;
        var terrainResult = encounterResolveTerrain(opts, period, night);
        if (terrainResult.status !== 'ok') {
            return {
                status: 'needs-context',
                timePeriod: period,
                time: encounterTimeLabel(period),
                timeRoll: timeRoll,
                night: night === undefined ? null : Boolean(night),
                terrain: null,
                needs: terrainResult.needs || ['terrain'],
                reason: terrainResult.reason || null,
                context: terrainResult,
                rng: timeRoll !== null,
                source: 'Ход'
            };
        }
        var check = encounterCheckEncounter(terrainResult.terrain, opts, rng);
        return {
            status: check.status,
            timePeriod: period,
            time: encounterTimeLabel(period),
            timeRoll: timeRoll,
            night: night === undefined ? null : Boolean(night),
            terrain: terrainResult.terrain,
            encounter: check.encounter,
            check: check,
            context: opts.periodTerrain || opts.route ? { status: 'resolved', assumed: terrainResult.assumed || null } : null,
            rng: timeRoll !== null || check.rng,
            source: 'Ход'
        };
    }

    // ---------- unified encounter workflow ----------

    function encounterValidateContext(context) {
        if (context === undefined || context === null) return {};
        if (typeof context !== 'object' || Array.isArray(context)) throw new Error('context должен быть объектом');
        var out = normalizeContext(context);
        if (context.time !== undefined && out.time === undefined) throw new Error('Недопустимое время контекста: ' + context.time);
        if (context.water !== undefined && out.water === undefined) throw new Error('Недопустимый водоём контекста: ' + context.water);
        return out;
    }

    function encounterValidatePeriod(value) {
        if (value === undefined) return null;
        var key = ii5Lower(value);
        if (key === 'morning' || key === 'утро') return 'morning';
        if (key === 'day' || key === 'день') return 'day';
        if (key === 'eveningornight' || key === 'evening-or-night' || key === 'вечер или ночь') return 'eveningOrNight';
        throw new Error('Недопустимый период встречи: ' + value);
    }

    function encounterValidateStart(opts) {
        if (!opts || typeof opts !== 'object') throw new Error('Нужны параметры встречи');
        if (opts.mode !== undefined && ENCOUNTER_MODES.indexOf(opts.mode) < 0) throw new Error('Неизвестный режим встречи: ' + opts.mode);
        if (opts.column !== undefined && !TABLES[opts.column]) throw new Error('Неизвестный столбец встречи: ' + opts.column);
        if (opts.articleId !== undefined && !REGISTRY[opts.articleId]) throw new Error('Неизвестная статья встречи: ' + opts.articleId);
        if (opts.known !== undefined && !REGISTRY[opts.known]) throw new Error('Неизвестная известная встреча: ' + opts.known);
        const article = opts.articleId || opts.known || opts.prepared?.articleId;
        if (opts.total !== undefined && ['dwarf','troll'].includes(article) && !opts.knownParty && !opts.parts && !opts.roles) {
            encounterReadPopulation(opts.total,encounterPopulationDecision(article,opts));
            const input = {...opts.fae,total:opts.total,kind:opts.kind ?? opts.fae?.kind,
                location:encounterPopulationInLair(opts) ? 'lair' : opts.fae?.location};
            if (!knownFaeCompositions(article,input).length)
                throw Error('Нет состава по статье для общей численности '+opts.total+' с учётом командиров и сопровождающих.');
        }
        if ((article === 'human-peasants' || article === 'human-caravan') && opts.total !== undefined && !opts.knownParty && !opts.parts && !opts.roles) {
            const humanKind = article === 'human-caravan' ? 'caravan' : (opts.civilianKind || opts.kind);
            if (humanKind !== undefined) {
                if (!civilianTotalFits(humanKind, opts.total)) throw civilianTotalError(humanKind, opts.total);
            } else {
                const fit = ['peasants','caravan','merchants'].filter(function (k) { return civilianTotalFits(k, opts.total); });
                if (!fit.length) throw new Error('Численность ' + opts.total + ' не подходит мирным жителям: крестьяне и обоз — 10–60 кратно 10, купцы с охраной — 2–12.');
                if (fit.length > 1) throw new Error('Численность ' + opts.total + ' подходит нескольким видам мирных жителей. Укажите вид («Крестьяне» или «Обоз»); купцы с охраной (2–12) задаются исправлением уже существующей встречи. Либо оставьте поле численности пустым — вид определит 2к6.');
            }
        }
        if (opts.terrain !== undefined) travelTerrain(opts.terrain);
        if (opts.route !== undefined && (!Array.isArray(opts.route) || !opts.route.length)) throw new Error('route должен быть непустым массивом');
        if (opts.route) opts.route.forEach(function (segment) {
            if (!segment || segment.terrain === undefined) throw new Error('Сегмент маршрута должен указывать местность');
            travelTerrain(segment.terrain);
            if (segment.period !== undefined) {
                var segmentPeriod = ii5Lower(segment.period);
                if (segmentPeriod !== 'evening' && segmentPeriod !== 'night' && segmentPeriod !== 'вечер' && segmentPeriod !== 'ночь') {
                    encounterValidatePeriod(segment.period);
                }
            }
        });
        if (opts.periodTerrain) {
            if (typeof opts.periodTerrain !== 'object') throw new Error('periodTerrain должен быть объектом');
            Object.keys(opts.periodTerrain).forEach(function (key) { travelTerrain(opts.periodTerrain[key]); });
        }
        if (opts.timeRoll !== undefined) assertFace(opts.timeRoll, 6);
        if (opts.encounterRoll !== undefined) assertFace(opts.encounterRoll, 6);
        if (opts.timePeriod !== undefined) encounterValidatePeriod(opts.timePeriod);
        if (opts.time !== undefined) {
            var timeKey = ii5Lower(opts.time);
            if (['morning', 'day', 'eveningornight', 'evening', 'night', 'утро', 'день', 'вечер', 'ночь'].indexOf(timeKey) < 0) throw new Error('Недопустимое время встречи: ' + opts.time);
        }
        if (opts.timeDice !== undefined) throw new Error('Время встречи задаётся одной к6, а не 2к6');
        if (opts.tableDice !== undefined) {
            if (!Array.isArray(opts.tableDice) || opts.tableDice.length !== 2) throw new Error('tableDice должен содержать две грани');
            assertFace(opts.tableDice[0], 6);
            assertFace(opts.tableDice[1], 6);
        }
        if (opts.activity !== undefined) encounterActivity({ known: opts.activity });
        if (opts.activitySum !== undefined && (!isWholeNumber(opts.activitySum) || opts.activitySum < 2 || opts.activitySum > 12)) throw new Error('activitySum должен быть 2–12');
        encounterValidateContext(opts.context);
        if (opts.detection !== undefined && (typeof opts.detection !== 'object' || Array.isArray(opts.detection))) throw new Error('detection должен быть объектом');
        if (opts.surprise !== undefined && (typeof opts.surprise !== 'object' || Array.isArray(opts.surprise))) throw new Error('surprise должен быть объектом');
        if (opts.reaction !== undefined && opts.reaction !== true && (typeof opts.reaction !== 'object' || Array.isArray(opts.reaction))) throw new Error('reaction должен быть объектом или true');
        if (opts.reinforcements !== undefined && (typeof opts.reinforcements !== 'object' || Array.isArray(opts.reinforcements))) throw new Error('reinforcements должен быть объектом');
        if (opts.lair !== undefined && opts.lair !== true && (typeof opts.lair !== 'object' || Array.isArray(opts.lair))) throw new Error('lair должен быть объектом или true');
        if (opts.treasure !== undefined && opts.treasure !== true && (typeof opts.treasure !== 'object' || Array.isArray(opts.treasure))) throw new Error('treasure должен быть объектом или true');
        return true;
    }

    function encounterStart(opts) {
        opts = opts || {};
        encounterValidateStart(opts);
        var period = opts.timePeriod !== undefined ? encounterValidatePeriod(opts.timePeriod) : null;
        var night = opts.night === undefined ? undefined : Boolean(opts.night);
        if (opts.time !== undefined) {
            var timeKey = ii5Lower(opts.time);
            if (timeKey === 'morning' || timeKey === 'утро') period = 'morning';
            else if (timeKey === 'day' || timeKey === 'день') period = 'day';
            else if (timeKey === 'eveningornight' || timeKey === 'вечер или ночь') period = 'eveningOrNight';
            else if (timeKey === 'evening' || timeKey === 'вечер') { period = 'eveningOrNight'; night = false; }
            else if (timeKey === 'night' || timeKey === 'ночь') { period = 'eveningOrNight'; night = true; }
        }
        var context = encounterValidateContext(opts.context);
        if (opts.context && opts.context.time !== undefined) context.time = opts.context.time;
        var input = ii5Clone(opts);
        input.timePeriod = period;
        input.night = night;
        return {
            version: VERSION,
            kind: 'encounter',
            status: 'started',
            stage: opts.mode === 'manual' ? (opts.articleId ? 'generation' : 'table') : 'time',
            mode: opts.mode || 'daily',
            input: input,
            time: opts.time !== undefined ? opts.time : null,
            timePeriod: period,
            timeRoll: opts.timeRoll !== undefined ? opts.timeRoll : null,
            night: night === undefined ? null : night,
            terrain: opts.terrain !== undefined ? travelTerrain(opts.terrain).id : null,
            column: opts.column || null,
            context: context,
            check: null,
            table: null,
            articleId: opts.articleId || opts.known || (opts.prepared && opts.prepared.articleId) || null,
            generation: null,
            activity: null,
            placement: null,
            detection: null,
            surprise: null,
            reaction: null,
            reinforcements: null,
            lair: null,
            treasure: null,
            contact: null,
            decisions: opts.decisions ? ii5Clone(opts.decisions) : {},
            pending: null,
            terminal: null,
            paused: false,
            corrections: [],
            history: [],
            rolls: []
        };
    }

    function encounterApplyPatch(out, patch) {
        if (!patch) return;
        if (typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Поправка должна быть объектом');
        if (patch.context !== undefined) {
            out.context = encounterValidateContext(Object.assign({}, out.context, patch.context));
            out.input.context = ii5Clone(out.context);
        }
        if (patch.decisions !== undefined) {
            if (typeof patch.decisions !== 'object' || Array.isArray(patch.decisions)) throw new Error('decisions должен быть объектом');
            out.decisions = Object.assign({}, out.decisions || {}, ii5Clone(patch.decisions));
        }
        if (patch.time !== undefined) {
            var key = ii5Lower(patch.time);
            if (key === 'morning' || key === 'утро') out.timePeriod = 'morning';
            else if (key === 'day' || key === 'день') out.timePeriod = 'day';
            else if (key === 'eveningornight' || key === 'вечер или ночь') out.timePeriod = 'eveningOrNight';
            else if (key === 'evening' || key === 'вечер') { out.timePeriod = 'eveningOrNight'; out.night = false; }
            else if (key === 'night' || key === 'ночь') { out.timePeriod = 'eveningOrNight'; out.night = true; }
            else throw new Error('Недопустимое время встречи: ' + patch.time);
            out.time = patch.time;
            out.input.time = patch.time;
        }
        if (patch.timePeriod !== undefined) {
            out.timePeriod = encounterValidatePeriod(patch.timePeriod);
            out.input.timePeriod = out.timePeriod;
        }
        if (patch.timeRoll !== undefined) {
            assertFace(patch.timeRoll, 6);
            out.timeRoll = patch.timeRoll;
            out.input.timeRoll = patch.timeRoll;
            out.timePeriod = encounterTimePeriod(patch.timeRoll);
        }
        if (patch.night !== undefined) {
            out.night = Boolean(patch.night);
            out.input.night = out.night;
        }
        if (patch.terrain !== undefined) {
            out.terrain = travelTerrain(patch.terrain).id;
            out.input.terrain = out.terrain;
        }
        if (patch.column !== undefined) {
            if (!TABLES[patch.column]) throw new Error('Неизвестный столбец встречи: ' + patch.column);
            out.column = patch.column;
            out.input.column = patch.column;
        }
        if (patch.route !== undefined) {
            if (!Array.isArray(patch.route) || !patch.route.length) throw new Error('route должен быть непустым массивом');
            patch.route.forEach(function (s) { travelTerrain(s.terrain); });
            out.input.route = ii5Clone(patch.route);
        }
        if (patch.periodTerrain !== undefined) {
            Object.keys(patch.periodTerrain).forEach(function (k) { travelTerrain(patch.periodTerrain[k]); });
            out.input.periodTerrain = ii5Clone(patch.periodTerrain);
        }
        if (patch.articleId !== undefined || patch.known !== undefined) {
            var articleId = patch.articleId !== undefined ? patch.articleId : patch.known;
            if (!REGISTRY[articleId]) throw new Error('Неизвестная статья встречи: ' + articleId);
            out.articleId = articleId;
            out.input.articleId = articleId;
            out.generation = null;
            out.activity = null;
            out.placement = null;
            out.detection = null;
            out.surprise = null;
            out.reaction = null;
            out.lair = null;
            out.treasure = null;
            if (out.stage !== 'time' && out.stage !== 'check' && out.stage !== 'table') out.stage = 'generation';
        }
        if (patch.localEncounter !== undefined) {
            if (!REGISTRY[patch.localEncounter]) throw new Error('Неизвестная местная встреча: ' + patch.localEncounter);
            out.articleId = patch.localEncounter;
            out.input.localEncounter = patch.localEncounter;
            out.stage = 'generation';
        }
        if (patch.total !== undefined) {
            out.input.total = ii5Whole(patch.total, 'Численность');
            out.decisions.total = out.input.total;
        }
        if (patch.parts !== undefined) {
            out.input.parts = ii5Clone(patch.parts);
        }
        if (patch.knownParty !== undefined) {
            out.input.knownParty = ii5Clone(patch.knownParty);
            if (patch.knownParty.parts) out.input.parts = ii5Clone(patch.knownParty.parts);
        }
        if (patch.activity !== undefined) {
            var knownActivity = encounterActivity({ known: patch.activity });
            out.input.activity = patch.activity;
            out.activity = knownActivity;
            out.placement = null;
            out.detection = null;
            out.surprise = null;
            out.reaction = null;
            if (['placement', 'detection', 'surprise', 'reaction', 'reinforcements', 'lair', 'treasure', 'done'].indexOf(out.stage) >= 0) out.stage = 'placement';
        }
        if (patch.activitySum !== undefined) {
            if (!isWholeNumber(patch.activitySum) || patch.activitySum < 2 || patch.activitySum > 12) throw new Error('activitySum должен быть 2–12');
            out.input.activitySum = patch.activitySum;
        }
        if (patch.activityDice !== undefined) {
            if (!Array.isArray(patch.activityDice) || patch.activityDice.length !== 2) throw new Error('activityDice должен содержать две грани');
            assertFace(patch.activityDice[0], 6);
            assertFace(patch.activityDice[1], 6);
            out.input.activityDice = patch.activityDice.slice();
        }
        if (patch.encounterRoll !== undefined) {
            assertFace(patch.encounterRoll, 6);
            out.input.encounterRoll = patch.encounterRoll;
            if (out.check) out.check = null;
        }
        if (patch.tableDice !== undefined) {
            if (!Array.isArray(patch.tableDice) || patch.tableDice.length !== 2) throw new Error('tableDice должен содержать две грани');
            assertFace(patch.tableDice[0], 6);
            assertFace(patch.tableDice[1], 6);
            out.input.tableDice = patch.tableDice.slice();
            out.table = null;
        }
        if (patch.placement !== undefined) {
            out.input.placement = ii5Clone(patch.placement);
        }
        if (patch.detection !== undefined) {
            if (typeof patch.detection !== 'object' || Array.isArray(patch.detection)) throw new Error('detection должен быть объектом');
            out.input.detection = ii5Clone(patch.detection);
        }
        if (patch.surprise !== undefined) out.input.surprise = ii5Clone(patch.surprise);
        if (patch.reaction !== undefined) out.input.reaction = ii5Clone(patch.reaction);
        if (patch.reinforcements !== undefined) out.input.reinforcements = ii5Clone(patch.reinforcements);
        if (patch.lair !== undefined) out.input.lair = ii5Clone(patch.lair);
        if (patch.treasure !== undefined) out.input.treasure = ii5Clone(patch.treasure);
        if (patch.evasion !== undefined) out.input.evasion = Boolean(patch.evasion);
        if (patch.contactAfterSigns !== undefined) out.input.contactAfterSigns = Boolean(patch.contactAfterSigns);
        if (patch.confrontation !== undefined) out.input.confrontation = Boolean(patch.confrontation);
        if (out.pending) {
            var pendingKind = out.pending.kind;
            if (pendingKind === 'terrain' && (patch.terrain !== undefined || patch.route !== undefined || patch.periodTerrain !== undefined || patch.night !== undefined || patch.time !== undefined || patch.timePeriod !== undefined || patch.timeRoll !== undefined)) out.pending = null;
            if (pendingKind === 'context' && patch.context !== undefined) out.pending = null;
            if ((pendingKind === 'decisions' || pendingKind === 'lair' || pendingKind === 'treasure' || pendingKind === 'reinforcements') && patch.decisions !== undefined) out.pending = null;
            if (pendingKind === 'article' && (patch.articleId !== undefined || patch.known !== undefined || patch.localEncounter !== undefined || patch.column !== undefined)) out.pending = null;
            if (pendingKind === 'placement' && (patch.placement !== undefined || patch.parts !== undefined || patch.total !== undefined)) out.pending = null;
        }
    }

    function encounterCapture(out, rng, before) {
        if (rng && rng.log) out.rolls = out.rolls.concat(rng.log().slice(before));
        return out;
    }

    function encounterTerminal(out, status, extra) {
        out.status = status;
        out.stage = 'done';
        out.paused = false;
        out.pending = null;
        out.terminal = Object.assign({ status: status }, extra || {});
        return out;
    }

    function encounterPause(out, status, kind, needs, extra) {
        out.status = status;
        out.paused = true;
        out.pending = Object.assign({ kind: kind, needs: needs || [] }, extra || {});
        return out;
    }

    function encounterAdvance(state, patch, rng) {
        if (!state || state.kind !== 'encounter') throw new Error('Нужно состояние встречи');
        rng = rng || createRollSource([]);
        var out = ii5Clone(state);
        encounterApplyPatch(out, patch);
        var before = rng.log() ? rng.log().length : 0;
        var guard = 0;
        while (guard++ < 60) {
            if (out.stage === 'done') {
                return encounterCapture(out, rng, before);
            }
            var stage = out.stage;
            out.history.push({ stage: stage, at: out.history.length });
            if (stage === 'time') {
                if (out.mode === 'manual') {
                    out.stage = out.articleId ? 'generation' : 'table';
                    continue;
                }
                if (out.mode === 'additional' && out.articleId && !out.terrain && !out.input.terrain
                    && !out.input.route && !out.input.periodTerrain && !out.column) {
                    if (!out.timePeriod) out.timePeriod = 'day';
                    out.time = out.time || encounterTimeLabel(out.timePeriod);
                    out.stage = 'check';
                    continue;
                }
                if (!out.timePeriod) {
                    var timeFace;
                    if (out.timeRoll !== null && out.timeRoll !== undefined) timeFace = out.timeRoll;
                    else if (out.input.timeRoll !== undefined) timeFace = out.input.timeRoll;
                    else timeFace = rng.d6('время встречи');
                    assertFace(timeFace, 6);
                    out.timeRoll = timeFace;
                    out.timePeriod = encounterTimePeriod(timeFace);
                }
                if (out.time === null || out.time === undefined) out.time = encounterTimeLabel(out.timePeriod);
                var terrainResult = encounterResolveTerrain(Object.assign({}, out.input, { terrain: out.terrain || out.input.terrain }), out.timePeriod, out.night);
                if (terrainResult.status !== 'ok') {
                    encounterPause(out, 'needs-context', 'terrain', terrainResult.needs || ['terrain'], { timePeriod: out.timePeriod, reason: terrainResult.reason || null });
                    return encounterCapture(out, rng, before);
                }
                out.terrain = terrainResult.terrain;
                out.context.time = out.context.time !== undefined ? out.context.time : encounterContextTime(out.timePeriod, out.night);
                out.stage = 'check';
                continue;
            }
            if (stage === 'check') {
                if (out.mode === 'manual') {
                    out.check = { status: 'manual', encounter: true, rng: false, note: 'Ручная встреча не проверяет вероятность' };
                    out.stage = 'table';
                    continue;
                }
                if (out.mode === 'additional') {
                    out.check = { status: 'additional', encounter: true, rng: false, note: 'Явная дополнительная встреча' };
                    out.stage = 'table';
                    continue;
                }
                if (out.check) {
                    out.stage = 'table';
                    continue;
                }
                var check = encounterCheckEncounter(out.terrain, out.input, rng);
                out.check = check;
                if (!check.encounter) {
                    encounterTerminal(out, 'no-encounter', { check: check, time: out.time, timePeriod: out.timePeriod, terrain: out.terrain });
                    return encounterCapture(out, rng, before);
                }
                out.stage = 'table';
                continue;
            }
            if (stage === 'table') {
                if (out.input.scene) {
                    encounterTerminal(out,'prepared-scene',{});
                    return encounterCapture(out,rng,before);
                }
                if (out.articleId) {
                    out.stage = 'generation';
                    continue;
                }
                if (out.mode === 'manual') {
                    encounterPause(out, 'needs-context', 'article', ['articleId'], { note: 'Для ручной встречи нужна статья или отряд' });
                    return encounterCapture(out, rng, before);
                }
                if (!out.column) {
                    if (out.input.localEncounter) {
                        out.articleId = out.input.localEncounter;
                        out.stage = 'generation';
                        continue;
                    }
                    encounterPause(out, 'needs-context', 'article', ['column'], { note: 'Нет столбца таблицы; нужна ручная или местная встреча' });
                    return encounterCapture(out, rng, before);
                }
                if (out.table && out.table.status === 'resolved') {
                    out.articleId = out.table.selected;
                    out.stage = 'generation';
                    continue;
                }
                var tableOpts = { resume: out.table && out.table.resume ? out.table.resume : null };
                if (!out.table) tableOpts.dice = out.input.tableDice;
                var selected = encounterSelectArticle(out.column, out.context, rng, tableOpts);
                out.table = selected;
                if (selected.status === 'needs-context') {
                    encounterPause(out, 'needs-context', 'context', selected.needs, { table: selected });
                    return encounterCapture(out, rng, before);
                }
                if (selected.status === 'no-valid') {
                    if (out.input.localEncounter) {
                        out.articleId = out.input.localEncounter;
                        out.stage = 'generation';
                        continue;
                    }
                    encounterTerminal(out, 'signs', { reason: 'no-valid', table: selected, note: 'Подходящих вариантов нет; возвращаются признаки присутствия, таблица не перебрасывается' });
                    return encounterCapture(out, rng, before);
                }
                if (selected.status === 'known') {
                    out.articleId = selected.selected;
                    out.stage = 'generation';
                    continue;
                }
                out.articleId = selected.selected;
                out.stage = 'generation';
                continue;
            }
            if (stage === 'generation') {
                if (!out.articleId) {
                    encounterPause(out, 'needs-context', 'article', ['articleId']);
                    return encounterCapture(out, rng, before);
                }
                if (!out.generation) {
                    if (out.articleId === 'naga' && out.input.askShore && out.context.shore == null && !out.context.lair) {
                        encounterPause(out, 'needs-context', 'context', ['shore']);
                        return encounterCapture(out, rng, before);
                    }
                    if (out.input.discoverLair && out.context.lair === undefined && !out.discovery) {
                        const rule = lairArticle(out.articleId).discovery;
                        if (rule?.mode === 'encounter' && out.articleId !== 'naga') {
                            out.discovery = lairDiscovery(out.articleId, {terrain:out.terrain, shore:out.context.shore},rng);
                            if (typeof out.discovery.inLair === 'boolean') out.context.lair = out.discovery.inLair;
                        }
                    }
                    // Обнаружение логова могло изменить контекст: проверяем известную
                    // численность до генерации и не теряем уже выполненные проверки.
                    if (out.input.total !== undefined && ['dwarf','troll'].includes(out.articleId) &&
                        !out.input.knownParty && !out.input.parts && !out.input.roles) {
                        const location = out.context.lair || out.input.inLair ? 'lair' : out.input.location;
                        const compositionInput = Object.assign({}, out.input.fae || {}, {
                            total: out.input.total,
                            kind: out.input.kind ?? out.input.fae?.kind,
                            location: location
                        });
                        if (!knownFaeCompositions(out.articleId, compositionInput).length) {
                            out.generation = {status:'referee', kind:'fae', articleId: out.articleId,
                                note: 'Численность ' + out.input.total + ' подходит только для наружной встречи, но обнаружено логово. Уточните численность или контекст (встреча в логове) и примените исправление.',
                                rolls: [], rng: false, source: REGISTRY[out.articleId].source};
                            encounterTerminal(out, 'referee', { generation: out.generation, note: out.generation.note });
                            return encounterCapture(out, rng, before);
                        }
                    }
                    var genOptions = Object.assign({}, out.input, out.input.generation || {}, {
                        terrain: out.terrain,
                        context: out.context,
                        decisions: out.decisions,
                        total: out.input.total,
                        parts: out.input.parts,
                        knownParty: out.input.knownParty,
                        shore: out.context.shore ?? out.input.shore,
                        deferTreasure: true,
                        location: out.context.lair || out.input.inLair ? 'lair' : out.input.location,
                        kind: out.input.kind,
                        fae: out.input.fae,
                        opponents: out.input.opponents,
                        equip: out.input.equip
                    });
                    out.generation = encounterGenerate(out.articleId, genOptions, rng);
                }
                if (out.generation.status === 'needs-decision' && out.generation.partial && out.decisions && Object.keys(out.decisions).length) {
                    out.generation = encounterResumeGeneration(out.generation.partial, out.decisions, rng);
                }
                if (out.generation.status === 'needs-decision') {
                    encounterPause(out, 'referee', 'decisions', out.generation.needs || [], { generation: out.generation });
                    return encounterCapture(out, rng, before);
                }
                if (out.generation.status === 'referee' || out.generation.status === 'part-of-party' || out.generation.status === 'not-applicable' || out.generation.status === 'invalid') {
                    encounterTerminal(out, 'referee', { generation: out.generation, note: out.generation.note || 'Требуется решение Рефери' });
                    return encounterCapture(out, rng, before);
                }
                out.stage = 'activity';
                continue;
            }
            if (stage === 'activity') {
                if (out.input.skipActivity) {
                    out.activity = { status: 'skipped', activity: null, rng: false };
                    out.placement = { status: 'skipped', rng: false };
                    out.stage = 'detection';
                    continue;
                } else if (!out.activity) {
                    out.activity = encounterActivity({ known: out.input.activity, sum: out.input.activitySum, dice: out.input.activityDice }, rng);
                }
                if (!out.activity.activity) {
                    encounterPause(out, 'referee', 'activity', ['activity']);
                    return encounterCapture(out, rng, before);
                }
                out.stage = 'placement';
                continue;
            }
            if (stage === 'placement') {
                if (out.input.skipPlacement) {
                    out.placement = { status: 'skipped', rng: false };
                    out.stage = 'detection';
                    continue;
                }
                if (!out.placement) {
                    out.placement = encounterPlace({
                        activity: out.activity.activity.id,
                        total: out.generation.total,
                        parts: out.generation.parts,
                        knownPlacement: out.input.placement,
                        scouts: out.input.scouts,
                        distributed: out.input.distributed,
                        positions: out.input.positions
                    });
                }
                if (out.placement.status === 'referee' || out.placement.status === 'needs-decision') {
                    encounterPause(out, 'referee', 'placement', ['placement'], { placement: out.placement });
                    return encounterCapture(out, rng, before);
                }
                out.stage = 'detection';
                continue;
            }
            if (stage === 'detection') {
                if (out.articleId==='tigbanua' && out.activity?.activity?.id==='ambush' && out.input.catWarning) {
                    out.detection = {status:'avoided',note:'Кошачьи предупредили о засаде тигбануа. Путники могут избежать встречи.'};
                    // Засады и контакта нет: итоги прежнего контакта не показываются.
                    out.contact = out.surprise = out.reaction = out.reinforcements = null;
                    encounterTerminal(out,'avoided',{note:out.detection.note});
                    return encounterCapture(out,rng,before);
                }
                if (!out.input.detection && !out.input.evasion) {
                    out.contact = { status: out.input.confrontation ? 'direct' : 'assumed', source: 'detection-not-requested' };
                    out.stage = 'surprise';
                    continue;
                }
                if (!out.detection) {
                    var detectionSpec = Object.assign({}, out.input.detection || {});
                    if (detectionSpec.checks) {
                        if (!Array.isArray(detectionSpec.checks) || detectionSpec.checks.length !== 2) throw new Error('Для двух скрывающихся сторон нужны две независимые проверки.');
                        var checks = detection.independentChecks(detectionSpec.checks, rng);
                        var direct = checks.some(function (check) { return check.status === 'automatic' || check.status === 'detected'; });
                        var signs = checks.some(function (check) { return check.status === 'signs'; });
                        var undecided = checks.some(function (check) { return check.status === 'referee' || check.status === 'duplicate'; });
                        out.detection = { status: direct ? 'detected' : signs ? 'signs' : undecided ? 'referee' : 'not-detected',
                            bilateral: true, checks: checks, detected: direct || signs, reveal: direct ? 'direct' : signs ? 'signs' : null };
                    } else {
                    var detectionObvious = detectionSpec.automatic || detectionSpec.impossible || detectionSpec.known || detectionSpec.referee
                        || (detectionSpec.controlledPassage && !detectionSpec.bypassObservers);
                    if (!detectionObvious && detectionSpec.hiding === undefined && detectionSpec.hidingSize === undefined) {
                        encounterPause(out, 'needs-context', 'detection', ['hiding'], { note: 'Для обнаружения нужна численность скрывающегося отряда' });
                        return encounterCapture(out, rng, before);
                    }
                    if (!detectionObvious && detectionSpec.searching === undefined && detectionSpec.searchingSize === undefined) {
                        encounterPause(out, 'needs-context', 'detection', ['searching'], { note: 'Для обнаружения нужна численность ищущего отряда' });
                        return encounterCapture(out, rng, before);
                    }
                    out.detection = detection.check(detectionSpec, rng);
                    }
                }
                if (out.detection.status === 'duplicate') {
                    encounterTerminal(out, 'referee', { detection: out.detection, note: out.detection.note || 'Повторная проверка не положена' });
                    return encounterCapture(out, rng, before);
                }
                if (out.detection.status === 'impossible' || out.detection.status === 'not-detected') {
                    encounterTerminal(out, 'avoided', { detection: out.detection, note: 'Обнаружение не удалось; скрывающийся отряд может избежать встречи' });
                    return encounterCapture(out, rng, before);
                }
                if (out.detection.status === 'signs' && !out.input.contactAfterSigns) {
                    encounterTerminal(out, 'signs', { detection: out.detection, note: 'Обнаружены только признаки присутствия; прямого контакта нет' });
                    return encounterCapture(out, rng, before);
                }
                if (out.detection.status === 'automatic' || out.detection.status === 'detected' || out.detection.status === 'signs') {
                    out.contact = { status: 'direct', detection: out.detection };
                    out.stage = 'surprise';
                    continue;
                }
                encounterTerminal(out, 'referee', { detection: out.detection });
                return encounterCapture(out, rng, before);
            }
            if (stage === 'surprise') {
                if (!out.surprise) {
                    if (!out.input.surprise && !out.input.rollSurprise && !out.input.confrontation) {
                        out.surprise = { status: 'not-rolled', rng: false, note: 'Внезапность не запрашивалась и не очевидна' };
                    } else {
                        var surpriseInput = Object.assign({}, out.input.surprise || {});
                        if (!surpriseInput.sides && out.input.sides) surpriseInput.sides = out.input.sides;
                        if (!surpriseInput.sides) surpriseInput.sides = [{ id: 'party' }, { id: 'opponent' }];
                        surpriseInput.articleId = out.articleId;
                        surpriseInput.ambush = out.activity?.activity?.id === 'ambush';
                        surpriseInput.rangerWarning ??= out.input.rangerWarning;
                        out.surprise = encounterSurprise(surpriseInput, rng);
                    }
                }
                out.stage = 'reaction';
                continue;
            }
            if (stage === 'reaction') {
                if (!out.reaction) {
                    if (!out.input.reaction && !out.input.rollReaction && !out.input.confrontation) {
                        out.reaction = { status: 'not-rolled', rng: false, note: 'Реакция не запрашивалась' };
                    } else {
                        var reactionInput = Object.assign({}, typeof out.input.reaction === 'object' ? out.input.reaction : {});
                        if (out.input.intentionsKnown) reactionInput.intentionsKnown = true;
                        if (out.input.peoples) reactionInput.peoples = out.input.peoples;
                        reactionInput.articleId = out.articleId;
                        reactionInput.humanWoman ??= out.input.humanWoman;
                        out.reaction = encounterReaction(reactionInput, rng);
                    }
                }
                out.stage = 'reinforcements';
                continue;
            }
            if (stage === 'reinforcements') {
                if (out.input.reinforcements && !out.reinforcements) {
                    var r = Object.assign({}, out.input.reinforcements);
                    if (r.type === 'dwarf') out.reinforcements = reinforcementsDwarf(r, rng);
                    else if (r.type === 'tengu') out.reinforcements = reinforcementsTengu(r, rng);
                    else if (r.type === 'goblin') out.reinforcements = reinforcementsGoblin(r, rng);
                    else if (r.type === 'elf') out.reinforcements = reinforcementsElf(r.party, r);
                    else if (r.type === 'lair') out.reinforcements = reinforcementsLairReserves(r.lair, r);
                    else out.reinforcements = reinforcementsResolve(r, rng);
                    if (out.reinforcements && (out.reinforcements.status === 'needs-context' || out.reinforcements.status === 'needs-decision')) {
                        encounterPause(out, 'referee', 'reinforcements', out.reinforcements.needs || [], { reinforcements: out.reinforcements });
                        return encounterCapture(out, rng, before);
                    }
                }
                out.stage = 'lair';
                continue;
            }
            if (stage === 'lair') {
                if (out.input.lair && !out.lair) {
                    var lairResult = encounterPrepareLair(out, out.input.lair, rng);
                    out.lair = lairResult;
                    if (lairResult && (lairResult.status === 'needs-decision' || lairResult.status === 'invalid')) {
                        encounterPause(out, 'referee', 'lair', lairResult.decisions || [], { lair: lairResult });
                        return encounterCapture(out, rng, before);
                    }
                } else if (out.lair && (out.lair.status === 'needs-decision' || out.lair.status === 'invalid')) {
                    if (!out.decisions || !Object.keys(out.decisions).length) {
                        encounterPause(out, 'referee', 'lair', out.lair.decisions || [], { lair: out.lair });
                        return encounterCapture(out, rng, before);
                    }
                    var resumed = lairFinish(out.lair.state || out.lair, out.decisions, rng);
                    if (resumed.status === 'needs-decision' || resumed.status === 'invalid') resumed.state = out.lair.state || out.lair;
                    out.lair = resumed;
                    if (resumed.status === 'needs-decision' || resumed.status === 'invalid') {
                        encounterPause(out, 'referee', 'lair', resumed.decisions || [], { lair: resumed });
                        return encounterCapture(out, rng, before);
                    }
                }
                out.stage = 'treasure';
                continue;
            }
            if (stage === 'treasure') {
                if (out.treasure && (out.treasure.status === 'needs-decision' || out.treasure.status === 'invalid')
                    && out.treasure.state && out.decisions && Object.keys(out.decisions).length) {
                    var resumedTreasure = lairFinish(out.treasure.state, out.decisions, rng);
                    if (resumedTreasure.status === 'needs-decision' || resumedTreasure.status === 'invalid') {
                        resumedTreasure.state = out.treasure.state;
                        out.treasure = resumedTreasure;
                    } else {
                        out.treasure = { status: 'prepared', treasure: resumedTreasure.treasure, lair: resumedTreasure, rng: true, note: 'Добыча собрана через логово; население повторно не бросалось' };
                    }
                }
                if (out.input.treasure && !out.treasure) {
                    if (out.lair && out.lair.treasure && out.lair.treasure.status !== 'not-created' && out.lair.treasure.status !== 'none') {
                        out.treasure = { status: 'from-lair', treasure: out.lair.treasure, rng: false, note: 'Добыча уже собрана логовом; второй сбор не создаётся' };
                    } else {
                        out.treasure = encounterPrepareTreasure(out, out.input.treasure, rng);
                    }
                    if (out.treasure && (out.treasure.status === 'needs-decision' || out.treasure.status === 'invalid' || out.treasure.status === 'locked')) {
                        encounterPause(out, 'referee', 'treasure', out.treasure.decisions || [], { treasure: out.treasure });
                        return encounterCapture(out, rng, before);
                    }
                }
                if (out.treasure && (out.treasure.status === 'needs-decision' || out.treasure.status === 'invalid' || out.treasure.status === 'locked')) {
                    encounterPause(out, 'referee', 'treasure', out.treasure.decisions || [], { treasure: out.treasure });
                    return encounterCapture(out, rng, before);
                }
                var finalStatus = out.contact && out.contact.status === 'direct' ? 'direct' : 'completed';
                if (out.input.confrontation && !out.contact) finalStatus = 'direct';
                encounterTerminal(out, finalStatus, { time: out.time, timePeriod: out.timePeriod, terrain: out.terrain, articleId: out.articleId, generation: out.generation });
                return encounterCapture(out, rng, before);
            }
            throw new Error('Неизвестная стадия встречи: ' + stage);
        }
        throw new Error('Слишком много стадий встречи без завершения');
    }

    function encounterCorrect(state, patch) {
        if (!state || state.kind !== 'encounter') throw new Error('Нужно состояние встречи');
        if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Поправка должна быть объектом');
        var out = ii5Clone(state);
        var order = ['time', 'check', 'table', 'generation', 'activity', 'placement', 'detection', 'surprise', 'reaction', 'reinforcements', 'lair', 'treasure', 'done'];
        function invalidateFrom(stageName) {
            var index = order.indexOf(stageName);
            if (index < 0) throw new Error('Неизвестная стадия: ' + stageName);
            var fields = {
                time: ['time', 'timePeriod', 'timeRoll', 'terrain', 'check', 'table', 'articleId', 'generation', 'activity', 'placement', 'detection', 'surprise', 'reaction', 'reinforcements', 'lair', 'treasure', 'contact', 'terminal'],
                check: ['check', 'table', 'articleId', 'generation', 'activity', 'placement', 'detection', 'surprise', 'reaction', 'reinforcements', 'lair', 'treasure', 'contact', 'terminal'],
                table: ['table', 'articleId', 'generation', 'activity', 'placement', 'detection', 'surprise', 'reaction', 'reinforcements', 'lair', 'treasure', 'contact', 'terminal'],
                generation: ['generation', 'activity', 'placement', 'detection', 'surprise', 'reaction', 'reinforcements', 'lair', 'treasure', 'contact', 'terminal'],
                activity: ['activity', 'placement', 'terminal'],
                placement: ['placement', 'detection', 'contact', 'terminal'],
                detection: ['detection', 'contact', 'terminal'],
                surprise: ['surprise', 'terminal'],
                reaction: ['reaction', 'terminal'],
                reinforcements: ['reinforcements', 'terminal'],
                lair: ['lair', 'treasure', 'terminal'],
                treasure: ['treasure', 'terminal']
            };
            (fields[stageName] || []).forEach(function (field) { out[field] = null; });
            out.stage = stageName;
            out.status = 'started';
            out.paused = false;
            out.pending = null;
            out.terminal = null;
            if (['time', 'check', 'table', 'generation', 'activity', 'placement', 'detection'].indexOf(stageName) >= 0) out.contact = null;
        }
        // Поля одной формы относятся к уже состоявшейся встрече.
        // Сначала проверяем всю поправку на копии, до продолжения и бросков.
        if (out.generation && Object.keys(patch).length &&
            Object.keys(patch).every(k => ['time','terrain','activity','total'].includes(k))) {
            if (patch.time !== undefined) {
                encounterApplyTimePatch(out, patch);
                // Явно указанное время заменяет прежний бросок: старый результат не сохраняется.
                out.timeRoll = null;
                if (out.input) delete out.input.timeRoll;
                if (out.timePeriod !== 'eveningOrNight') out.night = out.input.night = false;
                out.context.time = encounterContextTime(out.timePeriod, out.night);
                out.input.context = ii5Clone(out.context);
            }
            if (patch.terrain !== undefined) out.terrain = out.input.terrain = travelTerrain(patch.terrain).id;
            if (patch.activity !== undefined) {
                out.activity = encounterActivity({known:patch.activity});
                // Предупреждение кошачьих действует только в засаде: без неё прежний
                // вывод об избежанной встрече не сохраняется, обнаружение идёт заново.
                if (out.detection && out.detection.status === 'avoided') {
                    out.detection = null;
                    out.contact = null;
                }
                const victim = out.surprise?.sides?.find(s=>s.id==='party' && s.source==='roll');
                if (victim) {
                    const side = out.input.surprise?.sides?.find(s=>s.id==='party') || victim;
                    victim.threshold = surpriseThreshold(side,{articleId:out.articleId,ambush:out.activity.activity.id==='ambush',
                        rangerWarning:out.input.surprise?.rangerWarning ?? out.input.rangerWarning});
                    victim.surprised = victim.roll<=victim.threshold;
                    out.surprise.mutual = out.surprise.sides.length>1 && out.surprise.sides.every(s=>s.surprised);
                    out.surprise.note = out.surprise.mutual ? 'Возможна взаимная внезапность' : null;
                }
                out.input.activity = patch.activity;
            }
            if (patch.total !== undefined && ii5Whole(patch.total, 'Численность', true) !== out.generation.total) {
                if (['ogre','trau'].includes(out.articleId) && out.generation.result?.treasureRoll != null)
                    out.input.treasureRoll = out.generation.result.treasureRoll;
                if (out.articleId === 'goblin' && out.generation.party?.rolled?.bugbearCheck != null) {
                    out.input.fae = {...out.input.fae, bugbearCheck:out.generation.party.rolled.bugbearCheck >= 8};
                }
                // Сохраняем уже установленные вид мирных жителей, имущество и охрану,
                // а также семью руха: смена численности не перебрасывает определённое.
                if (out.articleId === 'human-peasants' || out.articleId === 'human-caravan') {
                    const oldCiv = out.generation.civilians;
                    if (oldCiv) {
                        out.input.civilianKind = oldCiv.kind;
                        out.input.civilianKnown = ii5Clone(oldCiv);
                    }
                }
                if (out.articleId === 'roc' && out.generation.result?.adults) {
                    out.input.rocKnown = ii5Clone(out.generation.result);
                }
                out.input.total = patch.total;
                out.input.knownPopulation = true;
                out.decisions = {};
                out.generation = out.lair = out.treasure = null;
                out.stage = 'generation';
            } else {
                out.stage = out.generation.status === 'resolved' ? 'placement' : 'generation';
            }
            out.placement = out.pending = out.terminal = null;
            out.status = 'started';
            out.paused = false;
        } else if (patch.time !== undefined || patch.timePeriod !== undefined || patch.timeRoll !== undefined || patch.night !== undefined) {
            invalidateFrom('time');
            encounterApplyTimePatch(out, patch);
        } else if (patch.terrain !== undefined || patch.route !== undefined || patch.periodTerrain !== undefined) {
            if (patch.terrain !== undefined) {
                out.terrain = travelTerrain(patch.terrain).id;
                out.input.terrain = out.terrain;
            }
            if (patch.route !== undefined) out.input.route = ii5Clone(patch.route);
            if (patch.periodTerrain !== undefined) out.input.periodTerrain = ii5Clone(patch.periodTerrain);
            invalidateFrom('check');
        } else if (patch.context !== undefined) {
            var previousStage = out.stage;
            var savedResume = out.table && out.table.resume ? ii5Clone(out.table.resume) : null;
            var savedDice = out.table && out.table.dice ? out.table.dice.slice() : null;
            out.context = encounterValidateContext(Object.assign({}, out.context, patch.context));
            out.input.context = ii5Clone(out.context);
            if (out.mode === 'manual' && out.articleId) {
                invalidateFrom('generation');
                out.stage = 'generation';
                out.corrections.push({ patch: ii5Clone(patch), at: out.corrections.length });
                return out;
            }
            invalidateFrom('table');
            if (previousStage === 'time' || previousStage === 'check') {
                out.stage = previousStage;
                out.table = null;
            } else if (savedResume) {
                // Дайсы таблицы независимы от контекста: сохраняем resume без повторного броска.
                out.table = { status: 'needs-context', resume: savedResume, needs: [], dice: savedDice };
            }
        } else if (patch.column !== undefined) {
            if (!TABLES[patch.column]) throw new Error('Неизвестный столбец встречи: ' + patch.column);
            out.column = patch.column;
            out.input.column = patch.column;
            invalidateFrom('table');
            out.table = null;
        } else if (patch.articleId !== undefined || patch.known !== undefined || patch.localEncounter !== undefined) {
            var articleId = patch.articleId !== undefined ? patch.articleId : (patch.known !== undefined ? patch.known : patch.localEncounter);
            if (!REGISTRY[articleId]) throw new Error('Неизвестная статья встречи: ' + articleId);
            out.articleId = articleId;
            out.input.articleId = articleId;
            invalidateFrom('generation');
        } else if (patch.total !== undefined || patch.parts !== undefined || patch.knownParty !== undefined) {
            if (patch.total !== undefined) {
                out.input.total = ii5Whole(patch.total, 'Численность', true);
                out.input.knownPopulation = true;
            }
            if (patch.parts !== undefined) out.input.parts = ii5Clone(patch.parts);
            if (patch.knownParty !== undefined) out.input.knownParty = ii5Clone(patch.knownParty);
            invalidateFrom('generation');
        } else if (patch.encounterRoll !== undefined) {
            assertFace(patch.encounterRoll, 6);
            out.input.encounterRoll = patch.encounterRoll;
            invalidateFrom('check');
        } else if (patch.tableDice !== undefined) {
            if (!Array.isArray(patch.tableDice) || patch.tableDice.length !== 2) throw new Error('tableDice должен содержать две грани');
            assertFace(patch.tableDice[0], 6);
            assertFace(patch.tableDice[1], 6);
            out.input.tableDice = patch.tableDice.slice();
            invalidateFrom('table');
            out.table = null;
        } else if (patch.decisions !== undefined) {
            out.decisions = Object.assign({}, out.decisions || {}, ii5Clone(patch.decisions));
            out.pending = null;
            if (out.generation && out.generation.status === 'needs-decision') out.stage = 'generation';
        } else if (patch.activity !== undefined) {
            out.input.activity = patch.activity;
            out.activity = encounterActivity({ known: patch.activity });
            invalidateFrom('placement');
        } else if (patch.placement !== undefined) {
            out.input.placement = ii5Clone(patch.placement);
            invalidateFrom('detection');
        } else if (patch.detection !== undefined) {
            out.input.detection = ii5Clone(patch.detection);
            invalidateFrom('detection');
        } else if (patch.surprise !== undefined) {
            out.input.surprise = ii5Clone(patch.surprise);
            invalidateFrom('surprise');
        } else if (patch.reaction !== undefined) {
            out.input.reaction = ii5Clone(patch.reaction);
            invalidateFrom('reaction');
        } else if (patch.reinforcements !== undefined) {
            out.input.reinforcements = ii5Clone(patch.reinforcements);
            invalidateFrom('reinforcements');
        } else if (patch.lair !== undefined) {
            out.input.lair = ii5Clone(patch.lair);
            invalidateFrom('lair');
        } else if (patch.treasure !== undefined) {
            out.input.treasure = ii5Clone(patch.treasure);
            invalidateFrom('treasure');
        } else {
            throw new Error('Поправка не меняет ни одного зависимого поля');
        }
        out.corrections.push({ patch: ii5Clone(patch), at: out.corrections.length });
        return out;
    }

    function encounterApplyTimePatch(out, patch) {
        if (patch.time !== undefined) {
            var key = ii5Lower(patch.time);
            if (key === 'morning' || key === 'утро') out.timePeriod = 'morning';
            else if (key === 'day' || key === 'день') out.timePeriod = 'day';
            else if (key === 'eveningornight' || key === 'вечер или ночь') out.timePeriod = 'eveningOrNight';
            else if (key === 'evening' || key === 'вечер') { out.timePeriod = 'eveningOrNight'; out.night = false; }
            else if (key === 'night' || key === 'ночь') { out.timePeriod = 'eveningOrNight'; out.night = true; }
            else throw new Error('Недопустимое время встречи: ' + patch.time);
            out.time = patch.time;
            out.input.time = patch.time;
        }
        if (patch.timePeriod !== undefined) {
            out.timePeriod = encounterValidatePeriod(patch.timePeriod);
            out.input.timePeriod = out.timePeriod;
        }
        if (patch.timeRoll !== undefined) {
            assertFace(patch.timeRoll, 6);
            out.timeRoll = patch.timeRoll;
            out.input.timeRoll = patch.timeRoll;
            out.timePeriod = encounterTimePeriod(patch.timeRoll);
        }
        if (patch.night !== undefined) {
            out.night = Boolean(patch.night);
            out.input.night = out.night;
        }
    }

    function encounterSerialize(state) {
        return JSON.stringify(state);
    }

    function encounterDeserialize(json) {
        var out = JSON.parse(json);
        if (out.version !== VERSION || out.kind !== 'encounter') throw new Error('Неподдерживаемое состояние встречи');
        return out;
    }

    function encounterPrepareLair(state, options, rng) {
        if (!state || !state.generation) throw new Error('Логово готовится после генерации отряда');
        var opts = typeof options === 'object' && options ? ii5Clone(options) : {};
        var articleId = state.articleId;
        var lairOptions = Object.assign({}, opts, { articleId: articleId, mode: opts.mode || 'visit', rng: rng || createRollSource([]) });
        var lairState = lairFromEncounter(state, lairOptions);
        if (lairState.status === 'not-applicable') return lairState;
        var decisions = opts.decisions || state.decisions || {};
        var finished = lairFinish(lairState, decisions, lairOptions.rng);
        if (finished.status === 'needs-decision' || finished.status === 'invalid') finished.state = lairState;
        return finished;
    }

    function encounterGenerateLairTreasure(lair, decisions, rng) {
        var clone = ii5Clone(lair);
        clone.encounterLinked = false;
        clone.knownTreasure = null;
        clone.treasure = null;
        clone.generated.treasure = false;
        var finished = lairFinish(clone, decisions || {}, rng || createRollSource([]));
        if (finished.status === 'needs-decision' || finished.status === 'invalid' || finished.status === 'locked') {
            finished.state = clone;
            return finished;
        }
        return { status: 'prepared', treasure: finished.treasure, lair: finished, rng: true, note: 'Добыча собрана через логово; население повторно не бросалось' };
    }

    // Обыск участников не требует создания места, входов или караула.
    function canSearchParty(st) {
        if (!st.generation?.total || partyNeedsDecision(st.generation) || !st.articleId) return false;
        const kind = LAIR_CLASS[lairBaseId(st.articleId)]?.treasure;
        return ['goblin','troll','dwarf','special:ogre','special:trau'].includes(kind);
    }

    function resolvePartyLoot(loot, rng) {
        for (const entry of loot.entries || []) {
            if (entry.count && !entry.hoard && treasureProfileSources(entry).length)
                prepareTreasureProfile(entry, rng);
        }
        return loot;
    }

    function searchParty(st, rng) {
        if (st.treasure) return st.treasure;
        if (!canSearchParty(st)) throw Error('Нет описанной процедуры обыска.');
        const g = st.generation;
        const outside = !lairEncounterInLair(st, g);
        if (!outside && st.lair?.treasure) return st.lair.treasure;
        const byRole = {};
        for (const part of g.parts || []) byRole[part.key] = (byRole[part.key] || 0) + part.count;
        if (st.articleId === 'ogre') byRole.ogres = g.total;
        if (st.articleId === 'trau') byRole.trau = g.total;
        const loot = lairBuildTreasure({articleId:st.articleId, outside, firstPresence:g.result?.treasureRoll, population:{byRole}}, {}, rng);
        if (outside) {
            delete loot.communal;
            for (const entry of loot.entries) delete entry.lairExtraProfile;
            loot.note = 'При встреченном отряде';
        }
        resolvePartyLoot(loot,rng);
        if (!outside && st.lair) st.lair.treasure = loot;
        return loot;
    }

    function encounterPrepareTreasure(state, options, rng) {
        var opts = typeof options === 'object' && options ? options : {};
        if (state.treasure && state.treasure.status === 'from-lair') return state.treasure;
        if (state.lair && state.lair.treasure && state.lair.treasure.status !== 'not-created' && state.lair.treasure.status !== 'none') {
            return { status: 'from-lair', treasure: state.lair.treasure, rng: false, note: 'Добыча уже собрана логовом; второй сбор не создаётся' };
        }
        if (state.lair && state.lair.status === 'needs-decision' && !state.lair.state) return state.lair;
        var lair = state.lair ? (state.lair.state || state.lair) : encounterPrepareLair(state, Object.assign({}, opts, { mode: 'visit' }), rng);
        if (lair.status === 'not-applicable') return { status: 'not-applicable', note: lair.note, rng: false };
        if (lair.status === 'needs-decision' || lair.status === 'invalid' || lair.status === 'locked') return lair;
        if (lair.treasure && lair.treasure.status !== 'not-created' && lair.treasure.status !== 'none') {
            return { status: 'prepared', treasure: lair.treasure, lair: lair, rng: false, note: 'Добыча уже собрана логовом' };
        }
        return encounterGenerateLairTreasure(lair, opts.decisions || state.decisions || {}, rng);
    }

    function encounterRun(opts, rng) {
        var state = encounterStart(opts);
        return encounterAdvance(state, null, rng);
    }

    // Районы в порядке таблицы XVIII. В каждой строке пороги дня и ночи,
    // затем результаты на 2, 3–4, 5–6, 7, 8–9, 10–11 и 12.
    const districts = [
        ["Кладбище", 12, 10, ["Сверхъестественное существо", "Животные", "Смотритель / могильщики", "Погребальная процессия", "Горожане / чужеземцы", "Преступники / стража", "Толпа / иное"]],
        ["Главная улица", 12, 11, ["Заклинатель", "Нищие", "Горожане", "Торговцы", "Горожане / чужеземцы", "Преступники / вербовщик", "Воинский отряд / иное"]],
        ["Рынок / лавки", 10, 11, ["Заклинатель", "Животные", "Торговцы", "Нищие", "Горожане / стража", "Преступники / вербовщик", "Толпа / иное"]],
        ["Военный район", 9, 10, ["Заклинатель", "Командир", "Стража", "Стража", "Воинский отряд", "Торговцы / вербовщик", "Преступники / иное"]],
        ["Бедный квартал", 11, 9, ["Заклинатель", "Нищие", "Горожане / крестьяне", "Уличная шайка", "Животные / толпа", "Преступники / чужеземцы", "Вербовщик / иное"]],
        ["Улица бедного квартала", 11, 10, ["Заклинатель", "Нищие / стража", "Горожане", "Преступники", "Уличная шайка / чужеземцы", "Вербовщик / животные", "Толпа / иное"]],
        ["Частный дом", 10, 9, ["Преступники", "Животные", "Слуги", "Член семьи владельца", "Посетители / торговцы", "Уличная шайка / толпа", "Стража / иное"]],
        ["Частная комната", 11, 12, ["Сверхъестественное существо", "Заклинатель / животные", "Слуги / частная охрана", "Посетитель", "Торговец / вербовщик", "Гонец / преступники", "Иное"]],
        ["Общественное здание", 10, 12, ["Заклинатель", "Нищие", "Стража", "Служащие", "Горожане / чужеземцы", "Преступники / торговцы", "Сборщик податей / игрок / иное"]],
        ["Богатый квартал", 11, 10, ["Заклинатель", "Знатный горожанин", "Стража", "Торговцы", "Нищие / горожане", "Преступники / вербовщик", "Животные / иное"]],
        ["Таверна / постоялый двор", 10, 9, ["Заклинатель", "Азартный игрок / пьяница", "Горожане", "Нищие", "Служащие / чужеземцы", "Преступники / вербовщик", "Драка / иное"]],
        ["Район складов / порт", 10, 9, ["Уличная шайка", "Частная охрана / стража", "Горожане", "Торговцы", "Животные / чужеземцы", "Преступники / нищие", "Вербовщик / иное"]]
    ];
    const nightChanges = {
        0:['Погребальная процессия','Духи','Мертвецы'],
        1:['Торговцы','Стража','Преступники','Уличная шайка'],
        2:['Торговцы','Сторожа','Преступники'],
        3:['Воинский отряд','Патруль'],
        7:['Посетитель','Преступники','Сверхъестественное существо'],
        9:['Торговцы','Стража','Частная охрана'],
        11:['Торговцы','Сторожа','Контрабандисты','Преступники']
    };
    function townOptions(district, sum, opts) {
        const row = [0,1,1,2,2,3,4,4,5,5,6][sum-2];
        const original = districts[district][3][row];
        let choices = original.split(' / ').map(n=>n[0].toUpperCase()+n.slice(1));
        const rule = nightChanges[district];
        if (opts.night && rule && opts.replace !== false)
            choices = choices.flatMap(n=>n===rule[0] ? rule.slice(1) : n);
        if (opts.outskirts) choices = choices.flatMap(n=> n==='Уличная шайка' ? ['Работники'] :
            n==='Преступники' ? ['Разбойники','Браконьеры'] : n);
        if (opts.village) choices = choices.flatMap(n=> n==='Уличная шайка' ?
            ['Сельский сход','Праздник','Религиозная церемония'] : n==='Горожане' ? ['Местные жители'] : n);
        return {original,choices};
    }

    function townParticipants(name, opts, rng) {
        const d = () => rng.d6(name), three = () => rng.d3(name), pair = () => rng.d2d6(name);
        const article = {'Воинский отряд':'human-soldiers','Заклинатель':'human-spellcaster',
            'Разбойники':'human-bandits','Крестьяне':'human-peasants'}[name];
        if (article) return {name,generation:encounterGenerate(article,{civilianKind:name==='Крестьяне'?'peasants':undefined,terrain:opts.outskirts ? terrainForColumn(opts.terrain) : 'city'},rng)};
        if (name==='Животные') {
            const roll = pair();
            const animal = ['Необычное животное','Осёл','Мул','Лошадь','Кошки','Собаки','Крысы','Собаки','Крысы','Кошка','Необычное животное'][roll-2];
            return {name:animal,count:roll===6 ? three() : [7,10].includes(roll) ? d() : [8,9].includes(roll) ? pair() : 1};
        }
        if (name==='Преступники') {
            const roll = d();
            return roll===1 ? {name:'Наёмный убийца',count:1} : roll===2 ? {name:'Воры',count:three()} :
                roll<=4 ? {name:'Головорезы',count:pair()} : {name:'Карманник',count:1};
        }
        if (name==='Драка') return {name,note:'Нападают ' + d() + ', обороняются ' + three()};
        if (name==='Азартный игрок' || name==='Игрок') return {name,count:1,note:pair()>=8 ? 'Профессионал' : ''};
        if (['Горожане','Местные жители','Нищие'].includes(name)) return {name,count:three()};
        if (name==='Стража') return {name,count:d()};
        if (name==='Толпа') return {name,count:10*d(),note:opts.outskirts ? 'Церемония, сев или сбор урожая' : ''};
        if (name==='Работники' || name==='Уличная шайка') return {name,count:pair(),note:name==='Работники' ? 'При необходимости с охраной' : ''};
        if (['Сельский сход','Праздник','Религиозная церемония','Погребальная процессия','Иное'].includes(name)) return {name};
        if (['Сторожа','Торговцы','Слуги','Гробовщики','Могильщики','Посетители','Служащие','Чужеземцы','Частная охрана','Контрабандисты','Патруль','Браконьеры','Духи','Мертвецы'].includes(name))
            return {name,note:'Численность определяет Рефери'};
        return {name,count:1};
    }

    function townChoose(event, choice, rng) {
        if (event.party) return event;
        if (!choice) choice = chooseUniform(event.choices,rng,'Вариант встречи');
        if (!event.choices.includes(choice)) throw new Error('Вариант недоступен.');
        event.party = townParticipants(choice,event.options,rng);
        return event;
    }

    function settlement(opts,rng) {
        const district = opts.district;
        const row = districts[district];
        if (!row) throw new Error('Выберите район.');
        const event = {district, options:opts, place:row[0], night:!!opts.night, status:'town'};
        if (!opts.known && !opts.outskirts) {
            const bonus = [4,5].includes(district) ? Number(!!opts.wealthy)+Number(!!opts.foreign) : 0;
            if (rng.d2d6('Вероятность встречи')+bonus < row[opts.night ? 2 : 1] ||
                (opts.threatening && rng.d6('Угрожающий отряд')<=3)) return {...event,status:'none'};
        }
        const content = opts.content ?? rng.d2d6('Содержание встречи');
        Object.assign(event,townOptions(district,content,opts));
        if (opts.outskirts && opts.period==='eveningOrNight' && opts.night == null && opts.replace !== false &&
            event.choices.includes(nightChanges[district]?.[0]))
            return {status:'time-choice',sum:opts.sourceSum,options:{...opts,content}};
        if (event.choices.length === 1 || opts.random) townChoose(event,null,rng);
        return event;
    }

    function outskirts(opts,rng) {
        const period = opts.period || encounterTimePeriod(rng.d6('Время встречи'));
        if (!opts.known && !encounterCheckEncounter(opts.terrain,{},rng).encounter)
            return {status:'none',place:encounterTimeLabel(period)+' · '+travelTerrain(opts.terrain).name};
        const sum = rng.d2d6('Выбор таблицы в окрестностях');
        if (period === 'eveningOrNight' && opts.night == null && (sum===6 || sum===7))
            return {status:'time-choice',sum,options:{...opts,period}};
        return outskirtsSource({...opts,period},sum,rng);
    }

    function outskirtsSource(opts,sum,rng) {
        if (sum >= (opts.night ? 6 : 8)) {
            const wild = encounterRun({mode:'additional',terrain:opts.terrain,column:opts.terrain,
                timePeriod:opts.period,night:opts.night,discoverLair:true,askShore:true},rng);
            return {status:'wild',wild};
        }
        return settlement({...opts,outskirts:true,known:true,sourceSum:sum},rng);
    }

    function townDetail(kind,rng) {
        if (kind==='alms') {
            if (rng.d2d6('Милостыня')<8) return 'Никто больше не подошёл.';
            return 'Подошли ещё ' + rng.d2d6('Нищие') + '. Из них карманников · ' + (rng.d3('Карманники')-1);
        }
        if (kind==='message') {
            const roll = rng.d6('Послание');
            return (roll<=3 ? 'Деловое предложение' : roll<=5 ? 'Ловушка' : 'Просьба о помощи') +
                (rng.d6('Осведомлённость гонца')>=4 ? '. Гонец знает больше.' : '');
        }
        const index = rng.d2d6('Обращение')-2;
        if (kind==='reason') return ['Обознался','Оскорблён','Хвастовство или провокация','Хвастовство или провокация','Просьба о помощи','Любопытство','Любопытство','Услышал разговор','Деловое предложение','Предложение работы','Важные или тайные сведения'][index];
        return (kind==='military' ?
            ['Тайное поручение','Служба на флоте','Служба на флоте','Служба в войске','Служба в войске','Гарнизон','Стража','Стража','Доставка донесения','Разведка','Особое поручение'] :
            ['Убийство по найму','Морское путешествие','Морское путешествие','Охрана каравана','Охрана каравана','Частная охрана','Телохранитель','Телохранитель','Доставка послания','Запугивание или применение силы','Особое поручение'])[index];
    }

    // Часть III. Каждый запрос независим. Начальные условия задаёт Рефери.
    const sky = ['Ясно', 'Облачно', 'Дождливо'];
    // За пределами прогноза погода неизвестна. Не подставляем сухой день.
    function snowConditions(days, o) {
        let closed = o.snowStart === 'closed';
        let yesterday = o.snowStart === 'snow';
        let unknown = !o.snowStart && ['winter','spring'].includes(o.season);
        let winter = o.season==='winter' || closed || yesterday || !!o.leavingWinter;
        for (const day of days) {
            const snowy = ['Снег','Сильный снегопад'].includes(day.name);
            const blizzard = day.name==='Метель';
            const rain = ['Дождь','Сильный дождь','Гроза'].includes(day.name) || (day.name==='Буря' && !o.dryStorm);
            const frost = ['Заморозки','Сильный мороз'].includes(day.name);
            const thaw = o.thawDay ? day.day===o.thawDay :
                winter && (rain || (o.season!=='winter' && !frost && !snowy && !blizzard));
            if (blizzard || (yesterday && snowy)) {
                closed = true;
                unknown = false;
            }
            day.snow = blizzard || day.name==='Песчаная буря' ? 'stop' :
                thaw ? 'thaw' : closed ? 'pass' : day.name==='Сильный снегопад' ? 'snow' : '';
            day.snowUnknown = unknown && !thaw;
            yesterday = snowy;
            if (thaw) closed = yesterday = unknown = winter = false;
        }
    }

    function weather(o, rng) {
      // День оттепели относится к своей неделе. Неделя и день не должны противоречить друг другу.
      let thawWeek = o.thawWeek;
      if (o.thawDay !== undefined) {
        const fromDay = Math.ceil(o.thawDay / 7);
        if (thawWeek !== undefined && thawWeek !== fromDay)
          throw new Error('День оттепели ' + o.thawDay + ' — это неделя ' + fromDay + ', а указана неделя оттепели ' + thawWeek + '. Оставьте одно из полей или исправьте значение.');
        thawWeek = fromDay;
      }
      const seasons = {
        spring: ['Заморозки', 'Дождь', 'Сильный дождь', 'Буря'],
        autumn: ['Заморозки', 'Дождь', 'Сильный дождь', 'Буря'],
        summer: ['Жара', 'Дождь', 'Сильный дождь', 'Гроза'],
        winter: ['Сильный мороз', 'Снег', 'Сильный снегопад', 'Метель'],
        desert: ['Жара', 'Облачно', 'Дождь', 'Песчаная буря'],
      };
      const season = seasons[o.season];
      let col = sky.indexOf(o.start);
      if (col < 0) {
        const d = rng.d6('Начальный столбец');
        col = d <= 3 ? 0 : d <= 5 ? 1 : 2;
      }
      const days = [],
        weeks = [];
      let dryWeeks = o.dryWeeks, ice = o.freeze;
      let mud = o.mud,
        previousFlood = o.previousFlood;
      for (let i = 1; i <= o.days; i++) {
        const d = rng.d6('Погода, день ' + i);
        const name =
          col === 0
            ? d === 1
              ? season[0]
              : sky[d === 6 ? 1 : 0]
            : col === 1
              ? d === 6
                ? 'Небо затягивается'
                : sky[d === 1 ? 0 : 1]
              : d <= 2
                ? sky[1]
                : season[d <= 4 ? 1 : d - 3];
        const fog = o.low && ['autumn', 'winter'].includes(o.season) && col === 1 && d === 2;
        days.push({ day: i, column: sky[col], d, name, fog });
        col = Math.min(2, Math.max(0, col + (d === 6 ? 1 : d === 1 ? -1 : 0)));
        if (i % 7 === 0) {
          const week = days.slice(-7);
          const heavy = week.filter(
            (x) => ['Сильный дождь', 'Гроза'].includes(x.name) || (x.name === 'Буря' && !o.dryStorm),
          ).length;
          const rain = heavy + week.filter((x) => x.name === 'Дождь').length;
          const flood = heavy >= 3;
          if (Number.isInteger(mud))
            mud = Math.max(0, Math.min(3, mud + (rain >= 4 || flood ? 1 : rain <= 1 ? -1 : 0)));
          const summary = { rain, heavy, mud, flood, lowRoads: flood && previousFlood };
          if (Number.isInteger(ice) && o.season === 'winter') {
            if (thawWeek === i / 7) ice = Math.max(0, ice - 2);
            else if (week.some(d => d.name === 'Сильный мороз')) ice = Math.min(3, ice + 1);
            summary.ice = ice;
          }
          if (Number.isInteger(dryWeeks) && o.season !== 'winter') {
            const heat = week.filter(d => d.name === 'Жара').length;
            if (rain >= 4 || flood || (dryWeeks < 4 && rain)) dryWeeks = 0;
            else if (!rain) dryWeeks += heat >= 3 ? 2 : 1;
            summary.dryWeeks = dryWeeks;
          }
          weeks.push(summary);
          previousFlood = flood;
        }
      }
      snowConditions(days,o);
      return { days, weeks, next: sky[col] };
    }
    function supplies(o, rng) {
      const dc = [
        [6, 5, 5],
        [5, 5, 5],
        [7, 8, 7],
        [9, 8, 8],
        [11, 11, 11],
        [11, 11, 5],
      ][o.area];
      const checks = [];
      for (const [i, key] of ['hunt', 'food', 'water'].entries()) {
        if (!o[key] || (i === 2 && o.known)) continue;
        const name = ['Охота', 'Корм', 'Вода'][i];
        const bonus = Number(i !== 2 && !!o.ranger) - (i === 0 ? 0 : o.drought || 0);
        const roll = rng.d2d6(name);
        const success = roll + bonus >= dc[i];
        checks.push({
          name,
          roll,
          bonus,
          target: dc[i],
          success,
          rations: success && i !== 2 ? rng.d6('Рационы') * (o.ranger ? 2 : 1) : 0,
        });
      }
      return { checks, water: checks.some((c) => c.success) ? rng.d6('Бурдюки воды') : 0, known: o.known };
    }
    function wind(o, rng) {
      const d = rng.d6('Направление ветра');
      const direction = o.previous ? 1 + ((o.previous + 5 + (d === 6 ? 1 : d === 1 ? -1 : 0)) % 6) : d;
      if (o.storm || o.keep) return { direction };
      const strength = rng.d2d6('Сила ветра');
      return {
        direction,
        wind: strength <= 3 ? 'Штиль' : strength <= 8 ? 'Обычный' : strength < 12 ? 'Сильный' : 'Шквал',
        days: strength === 12 ? 1 : rng.d6('Срок ветра'),
      };
    }
    // Экипаж, места, груз, ход на вёслах и под парусом, минимум для гребли.
    const vessels = [
      [1, 5, 40, 3, 0, 1],
      [3, 9, 120, 4, 6, 2],
      [4, 24, 480, 2, 4, 2],
      [42, 80, 1200, 6, 9, 22],
      [6, 60, 3840, 0, 6, 0],
      [115, 150, 1800, 6, 8, 61],
    ];
    function sail(o) {
      const [full, seats, capacity, row, sail, min] = vessels[o.ship];
      const people = o.people ?? o.crew,
        load = (o.cargo || 0) + 10 * Math.max(0, people - full);
      const stop = (note) => ({ note, distance: 0 });
      if (people < o.crew || people > seats || load > capacity)
        return stop('Проверьте экипаж, число мест и вместимость судна.');
      const river = o.zone < 3;
      if (o.block) return stop('Участок закрыт для этого судна.');
      if (river) {
        const size = Math.max(0, o.zone - Number(!!o.dry));
        if (o.dry && o.zone === 0 && !o.deep) return stop('При обмелении малой реки нужна известная глубина.');
        if (o.ship > 2 * size + 1) return stop('Река слишком мала для судна.');
        if (o.ice >= 2 || (o.ice === 1 && o.zone === 0)) return stop('Река замёрзла.');
      } else {
        if ([0, 2].includes(o.ship) || (o.ship === 1 && o.zone === 4))
          return stop('Судно не рассчитано на эту акваторию.');
        if (o.harbour && o.ice === 3) return stop('Гавань замёрзла.');
      }
      if (o.sailing === 2) {
        if (o.harbour) return stop('Судно в гавани.');
        if (o.wind === 3 && !river) return stop('В шквал обстоятельства определяет Рефери.');
        const drift = river ? (o.current ? 1 : 0) : o.wind;
        return {distance: drift * (o.hours ?? 12) / 12, note: !drift ? 'Судно остаётся на месте' :
            river ? 'Снос по течению' : 'Снос к стороне ' + o.direction, load, capacity, seats};
      }
      if (o.damage === 2) return stop('Тяжёлое повреждение. Самостоятельный ход невозможен.');
      if (o.harbour && o.wind === 3) return stop('Шквал. Переждите в гавани.');
      const sailing = !!o.sailing;
      let speed = sailing ? sail : row;
      if (!speed) return stop('У судна нет такого способа хода.');
      if (o.crew < (sailing ? Math.ceil(full / 2) : min) || (sailing && o.untrained))
        return stop('Не хватает команды для выбранного хода.');
      let magicalHours = sailing ? o.magic || 0 : 0;
      if (sailing) {
        if (o.wind === 3 || o.narrow) return stop('Паруса нужно убрать.');
        const delta = Math.abs(o.bearing - o.direction);
        const offset = Math.min(delta, 6 - delta);
        if (!o.wind || offset === 3) speed = 0;
        else if (offset === 2) speed /= 2;
        else if (o.wind === 2) speed += 2 - offset;
        if (!speed && !magicalHours) return stop('Под парусом этим курсом идти нельзя.');
      }
      const hours = o.hours ?? 12;
      const fog = Math.min(hours, o.fog || 0);
      const moving = hours - (o.harbour ? fog : fog / 2);
      magicalHours = Math.min(moving, magicalHours);
      const normal = speed * (!river && o.rune ? 2 : 1);
      let distance = (normal * (moving - magicalHours) + sail * 2 * magicalHours) / 12;
      if (o.crew < full) distance /= 2;
      if (o.damage === 1) distance /= 2;
      if (o.tow) distance /= 2;
      if (river && o.ice === 1) distance /= 2;
      if (river) distance += ((o.current || 0) * (speed ? hours - (o.harbour ? fog : 0) : magicalHours)) / 12;
      return {
        distance,
        load,
        capacity,
        seats,
        note:
          distance < 0 ? 'Снос вниз по течению' : distance === 0 ? 'Судно остаётся на месте' : 'Путь открыт',
      };
    }
    function storm(o, rng) {
      if (o.zone === 'safe' || o.zone === 'river')
        return { coast: o.zone === 'river' ? 'На реке проверка не нужна' : 'Суда в укрытии', results: [] };
      const sea = o.zone === 'sea';
      const coast = sea ? 0 : o.coast || Math.ceil(rng.d6('Берег участка') / 2);
      const results = Array.from({ length: o.count }, (_, i) => {
        if (coast === 3) return 'Судно и люди спасены';
        const d = rng.d6('Судно ' + (i + 1));
        if (coast === 1) {
          if (d <= 3) return 'Судно разбито, все в воде';
          if (d === 6) return 'Все спасены, тяжёлое повреждение';
          const saved =
            o.people == null
              ? 'половина (' + (d === 4 ? 'округлить вниз' : 'округлить вверх') + ')'
              : (d === 4 ? Math.floor : Math.ceil)(o.people / 2);
          return 'Судно потеряно, на берегу ' + saved + ', остальные в воде';
        }
        return d === 1
          ? 'Тяжёлое повреждение'
          : d === 2 || (sea && d === 3)
            ? 'Среднее повреждение'
            : d === 3
              ? 'Лёгкое повреждение'
              : 'Без новых повреждений';
      });
      return {
        coast: ['Открытое море', 'Скалы', 'Камни и отмели', 'Пологий берег'][coast],
        drift: sea || o.zone === 'washed',
        results,
      };
    }
    function crossing(o, rng) {
      if (o.impossible) return 'Переправа здесь невозможна. Ищите другое место.';
      const ford = o.means === 'ford' || (o.dry && o.gentle && o.size < 2 && (!o.carts || o.firm));
      const open = ford && !o.flood && o.mud < 3 && (o.mud !== 2 || (o.mounted && !o.carts));
      if (o.means === 'bridge' || open)
        return (open ? 'Брод открыт' : 'Мост пригоден') + (o.army ? ' для колонны. Без задержки.' : ' для отряда. Время определяет Рефери.' + (o.fast ? ' Учтите быстрое течение.' : ''));
      if (o.means === 'ice') {
        const ok = !o.thaw && o.ice > o.size && (!o.mounted || o.ice >= 2) && (!o.carts || o.prepared);
        return ok ? 'Возможна переправа по установившемуся льду.' : 'Лёд непригоден для такой переправы.';
      }
      const prefix = ford ? 'Брод закрыт для этого отряда. ' : '';
      if (!o.army)
        return (
          prefix +
          (o.means === 'boats' ? 'Используйте лодки. ' : '') +
          'Рефери определяет время по числу рейсов и действиям отряда. ' +
          (o.fast ? 'Учтите быстрое течение при выборе места и средств.' : '')
        );
      if (!o.size || o.means === 'boats') return prefix + 'Один походный день.';
      if (o.means === 'train') return prefix + 'Два походных дня с мостовым обозом.';
      if (o.means !== 'unknown') return prefix + 'Проверьте доступные средства переправы.';
      const d = rng.d6('Средства переправы для всей колонны');
      return d === 1
        ? 'Нет лодок и леса. Ищите другое место.'
        : d === 2
          ? 'Строительство плотов займёт неделю.'
          : d <= 4
            ? 'Сбор лодок и переправа займут три походных дня.'
            : 'Сбор лодок и переправа займут два походных дня.';
    }
    function terrainCell(hex, rng) {
      const test = (label, n) => rng.d2d6(label) >= n;
      const cell = [];
      if (hex === 'mountains' && !test('Открытая клетка', 9)) return ['mountain'];
      if (hex === 'hills' && test('Холм', 7)) cell.push('hill');
      const forest = { open: 10, forest: 7, hills: 9, coast: 10, mountains: 8 }[hex];
      if (forest && test('Лес', forest)) cell.push('forest');
      if ((hex === 'swamp' || hex === 'coast') && test('Болото', hex === 'coast' ? 10 : 7))
        cell.unshift('swamp');
      else if ((hex === 'open' || hex === 'coast') && test('Холм', 10)) cell.unshift('hill');
      if (hex === 'desert' && test('Дюна', 10)) cell.push('dune');
      return cell.length ? cell : ['plain'];
    }
    const journey = { weather, supplies, wind, sail, storm, crossing, vessels, terrainCell };

    var encounters = {
        town:{districts,run:settlement,choose:townChoose,options:townOptions,detail:townDetail,outskirts,source:outskirtsSource},
        modes: ENCOUNTER_MODES,
        probability: ENCOUNTER_PROBABILITY,
        activities: ACTIVITY_ROWS,
        timePeriod: encounterTimePeriod,
        timeLabel: encounterTimeLabel,
        contextTime: encounterContextTime,
        probabilityFor: encounterProbability,
        check: encounterCheckEncounter,
        dailyCheck: encounterDailyCheck,
        resolveTerrain: encounterResolveTerrain,
        selectArticle: encounterSelectArticle,
        generate: encounterGenerate,
        populationDecision: encounterPopulationDecision,
        resumeGeneration: encounterResumeGeneration,
        activity: encounterActivity,
        surprise: encounterSurprise,
        reaction: encounterReaction,
        place: encounterPlace,
        prepareLair: encounterPrepareLair,
        prepareTreasure: encounterPrepareTreasure,
        start: encounterStart,
        advance: encounterAdvance,
        resume: encounterAdvance,
        run: encounterRun,
        correct: encounterCorrect,
        serialize: encounterSerialize,
        deserialize: encounterDeserialize
    };
    // <<< II.5 TRAVEL & ENCOUNTER ORCHESTRATION <<<

    // ---------- exports ----------

    return {
        VERSION: VERSION,
        REVISION: REVISION,
        SOURCE: SOURCE,
        columns: COLUMNS,
        registry: REGISTRY,
        registryList: REGISTRY_LIST,
        table: TABLES,
        cell: function (column, sum) { return TABLES[column] ? TABLES[column][sum] : null; },
        creature: function (id) { return REGISTRY[id] || null; },
        createRollSource: createRollSource,
        chooseUniform: chooseUniform,
        population: {
            fixed: fixed,
            dice: dice,
            approximate: approximate,
            unknown: unknown,
            complex: complex,
            describe: describePopulation,
            roll: rollPopulation
        },
        formulas: {
            all: FORMULAS,
            byId: FORMULA_BY_ID,
            groupNames: FORMULA_GROUP_NAMES,
            counts: FORMULAS.reduce(function (acc, f) { acc[f.group] = (acc[f.group] || 0) + 1; return acc; }, {}),
            modesFor: formulaModes,
            canLearn: formulaCanLearn,
            filter: formulasFilter,
            initialCommonCandidates: initialCommonCandidates,
            validateInitialCommon: validateInitialCommon,
            spellMultiplier: spellMultiplier
        },
        humans: {
            tables: HUMAN_TABLES,
            terrainForColumn: terrainForColumn,
            rollSoldierTotal: rollSoldierTotal,
            rollComposition: rollComposition,
            setComposition: setComposition,
            weaponFor: weaponFor,
            applyWeaponRestrictions: applyWeaponRestrictions,
            armorRowFor: armorRowFor,
            armorForRow: armorForRow,
            rollWeapons: rollWeapons,
            rollArmor: rollArmor,
            rollShields: rollShields,
            rollTransport: rollTransport,
            createGroup: createGroup,
            equipGroup: equipGroup,
            generateGroup: generateGroup,
            rollCivilians: rollCivilians,
            resolveCivilianGuards: resolveCivilianGuards,
            rollHumanStatus: rollHumanStatus,
            humanProperty: humanProperty,
            rollMagicItem: rollMagicItem,
            rollSpellcaster: rollSpellcaster,
            humanCard: humanCard,
            groupCard: groupCard,
            attachMagicItem: attachHumanMagicItem,
            generateMagicItemFromHuman: generateMagicItemFromHuman
        },
        treasures: {
            cache: {
                table: CACHE_TABLE,
                cell: cacheCell,
                parse: parseCacheCell,
                roll: rollCache,
                totals: cacheTotals,
                itemValue: itemValueBronze,
                coinValues: cacheCoinValues
            },
            coins: { load: coinLoad, sale: saleValue, buyers: BUYERS, value: coinValue, breakdown: coinBreakdown, fromSilver: silverToBronze },
            gems: { roll: rollGem, rollMany: rollGems, load: gemLoad },
            jewelry: { roll: rollJewelry, table: JEWELRY_TABLE },
            finds: {book:bookItem, map:mapItem, document:documentItem, material:naturalMaterial, verify:verifyInformation},
            things: { table: THING_TABLE, roll: rollThing, barrel: rollBarrel },
            magic: {
                rollFind: rollMagicFind,
                generate: generateMagicItem,
                sword: rollSword,
                swordClaim: swordClaim,
                armor: rollArmorShield,
                amulet: rollAmulet,
                talisman: rollTalisman,
                artifact: rollArtifact,
                artifactForm: rollArtifactForm,
                artifactList: rollArtifactList,
                statueEffect: rollStatueEffect,
                fromHuman: generateMagicItemFromHuman,
                rules: MAGIC_RULES,
                gifts: SWORD_GIFTS,
                amulets: AMULET_INFO,
                talismans: TALISMAN_INFO,
                artifacts: ARTIFACT_INFO,
                forms: ARTIFACT_FORMS,
                list: ARTIFACT_LIST
            }
        },
        hoards: {
            generate: generateHoard,
            fromCounts: lairHoardFromCounts,
            profiles: { sources: treasureProfileSources, prepare: prepareTreasureProfile, complete: completeTreasureProfile, validate: validateProfileResolution },
            expandItem: expandHoardItem,
            expand: expandHoard,
            totals: hoardTotals,
            dragon: dragonHoard,
            djinn: djinnHoard,
            anakim: anakimHoard,
            ifrit: ifritHoard,
            naga: nagaHoard,
            nagaGem: nagaGem,
            ghoul: ghoulHoard,
            rakshasa: rakshasaHoard,
            interests: rollInterests,
            interestInfo: INTEREST_INFO
        },
        lairs: {
            coverage: lairCoverage,
            article: lairArticle,
            types: LAIR_TYPES,
            type: lairType,
            discovery: lairDiscovery,
            populationFor: lairPopulationFor,
            population: {
                fromParty: function (party, meta) { return lairPopulation(party, meta); },
                known: function (roles, meta) { return lairPopulation(roles, meta); },
                refresh: lairRefreshPopulation,
                allocate: lairAllocate,
                conservation: lairConservation,
                remaining: lairRemaining
            },
            structure: {
                validateWalls: lairValidateChamberWalls
            },
            magic: {
                guardTable: lairGuardTable,
                beneficialRunes: LAIR_BENEFICIAL_RUNES,
                createMaster: lairCreateMaster,
                createPattern: lairCreatePattern,
                attach: lairAttachPattern,
                capacity: lairRuneCapacity,
                doorCheck: lairDoorCheck,
                intersectionCheck: lairIntersectionCheck,
                patternFromTable: lairPatternFromTable
            },
            treasure: {
                fromCounts: lairHoardFromCounts
            },
            start: lairStart,
            finish: lairFinish,
            partyNeedsDecision, canSearchParty, searchParty, resolvePartyLoot,
            loot: (lair,rng) => lair.treasure || lairBuildTreasure(lair,lair.values,rng) || {status:'none',entries:[]},
            create: lairCreate,
            fromEncounter: lairFromEncounter,
            fromPopulation: lairFromPopulation,
            correctPopulation: lairCorrectPopulation,
            setSideEntranceLevel: lairSetSideEntranceLevel,
            serialize: lairSerialize,
            deserialize: lairDeserialize
        },
        dragons: {
            ages: DRAGON_AGES,
            sizes: DRAGON_SIZES,
            wounds: DRAGON_WOUNDS,
            speeds: DRAGON_SPEEDS,
            heads: DRAGON_HEADS,
            scales: DRAGON_SCALES,
            features: DRAGON_FEATURE_SETS,
            breathTable: DRAGON_BREATH,
            lairs: DRAGON_LAIRS,
            create: createDragon,
            createForEncounter: createDragonForEncounter,
            ageByStep: dragonAgeByStep,
            lair: rollDragonLair,
            lairState: dragonLairState,
            pairing: dragonPairing,
            pairingDuration: dragonPairingDuration,
            eggs: dragonEggs,
            hoard: dragonHoardFor
        },
        bestiary: {
            all: BESTIARY,
            get: bestiaryGet,
            resolve: bestiaryResolve,
            special: bestiarySpecial,
            handlers: BESTIARY_SPECIAL,
            traitKeys: BESTIARY_TRAIT_KEYS,
            anakim: bestiaryAnakim,
            djinn: bestiaryDjinn,
            ifrit: bestiaryIfrit,
            naga: bestiaryNaga,
            hydra: {
                create: bestiaryHydra,
                attack: hydraAttack,
                teeth: hydraTeeth,
                poisonCheck: hydraPoisonCheck
            },
            roc: {
                encounter: rocEncounter,
                wounds: rocWounds,
                stageSize: rocStageSize,
                firstFlight: rocFirstFlight,
                nestTreasure: rocNestTreasure,
                woundsTable: ROC_WOUNDS
            },
            griffin: bestiaryGriffin,
            tengu: {
                encounter: bestiaryTengu,
                city: tenguCity,
                reinforcements: tenguReinforcements
            },
            willOWisp: {
                disposition: willOWispDisposition,
                charm: willOWispCharm
            },
            seaSerpent: bestiarySeaSerpent,
            lycanthrope: {
                resolve: bestiaryLycanthrope,
                amulet: lycanthropeAmulet
            },
            unicorn: bestiaryUnicorn,
            ogre: bestiaryOgre,
            trau: bestiaryTrau,
            changeling: bestiaryChangeling,
            vampire: {
                charm: vampireCharm,
                repel: vampireRepel,
                form: vampireForm,
                forms: VAMPIRE_FORMS
            },
            basilisk: { touch: basiliskTouch },
            sphinx: {
                headSex: sphinxHeadSex,
                beastHead: sphinxBeastHead,
                riddle: sphinxRiddle
            },
            chimera: { breath: chimeraBreath },
            hydraSpawn: hydraSpawn,
            elemental: {
                info: elementalInfo,
                summonMultiplier: elementalSummonMultiplier,
                all: ELEMENTAL_INFO
            },
            aitvaras: aitvarasService,
            leshy: leshyForm
        },
        fae: {
            songs: FAE_SONGS,
            runes: FAE_RUNES,
            byId: FAE_BY_ID,
            catalog: faeCatalog,
            sequences: faeSequences,
            repertoire: faeRepertoire,
            validateRepertoire: faeValidateRepertoire,
            fairyRank: faeFairyRank,
            goblinKingMagic: faeGoblinKingMagic,
            humanCommonForCaste: faeHumanCommonForCaste,
            elfHumanSpellCompletion: faeElfHumanSpellCompletion,
            permanentRunes: FAE_PERMANENT_RUNES,
            canBindPermanent: faeCanBindPermanent,
            guardRune: faeGuardRune,
            craft: FAE_CRAFT,
            lightIron: faeLightIron,
            resolveLightAndFae: faeResolveLightAndFae,
            relations: {
                between: faeBetween,
                all: FAE_RELATIONS,
                universalRandomReaction: false
            },
            treasure: {
                profile: FAE_TREASURE,
                fairy: faeFairyTreasure,
                fairyGem: faeFairyGem
            },
            fairyGem: faeFairyGem,
            fairyCastle: FAE_POPULATIONS.fairyCastle,
            dwarfTribe: faeDwarfTribe,
            equipment: FAE_EQUIPMENT,
            parties: {
                start: faeStartParty,
                finish: faeFinishParty
            },
            populations: FAE_POPULATIONS,
            goblinAttack: faeGoblinAttack,
            dwarfReinforcement: faeDwarfReinforcement,
            dwarfSpecialMission: faeDwarfSpecialMission,
            dwarfGreatArmyEnemy: faeDwarfGreatArmyEnemy,
            dwarfHumanAffiliation: faeDwarfHumanAffiliation,
            trollLordMagic: faeTrollLordMagic,
            trollPartyMagic: faeTrollPartyMagic,
            trollMounts: faeTrollMounts,
            elfAttack: faeElfAttackDecision,
            detachElves: faeDetachElves,
            darkElfAmbush: faeDarkElfAmbush,
            darkElfFate: faeDarkElfFate,
            bugbear: faeBugbearEncounter,
            religion: faeReligion
        },
        travel: travel,
        navigation: navigation,
        detection: detection,
        journey: journey,
        encounters: encounters,
        reinforcements: reinforcements,
        pursuit: pursuit,
        placement: placement,
        resolveCell: resolveCell,
        rollEncounter: rollEncounter,
        RefereeDecision: RefereeDecision
    };
})();

