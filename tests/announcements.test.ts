import { beforeEach, describe, expect, it } from 'vitest';
import { AnnouncementEngine } from '../src/announcements/engine.js';
import { createDb, createRepos, type Repos } from '../src/db/index.js';
import { FakeGateway, silentLogger } from './fakes.js';

const CHAT1 = '111@g.us';
const CHAT2 = '222@g.us';

let repos: Repos;
let gw: FakeGateway;
let engine: AnnouncementEngine;
let now: Date;

beforeEach(() => {
  repos = createRepos(createDb(':memory:'));
  gw = new FakeGateway();
  now = new Date(2026, 11, 16, 10, 0);
  engine = new AnnouncementEngine({
    repos,
    gateway: gw,
    logger: silentLogger(),
    now: () => now,
  });
});

describe('AnnouncementEngine: мгновенная отправка', () => {
  it('разовое объявление: отправка, статус sent, last_sent_at', async () => {
    const { id, result } = await engine.createAndMaybeSend({
      content: 'Важное объявление',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: false,
      schedule: null,
    });
    expect(result?.sent).toBe(1);
    expect(gw.sent).toHaveLength(1);
    expect(gw.sent[0]!.text).toContain('Важное объявление');
    const row = repos.announcements.get(id)!;
    expect(row.status).toBe('sent');
    expect(row.lastSentAt).not.toBeNull();
  });

  it('заголовок жирным, контент после пустой строки', async () => {
    await engine.createAndMaybeSend({
      title: 'Внимание',
      content: 'текст',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: false,
      schedule: null,
    });
    expect(gw.sent[0]!.text).toBe('📣 *Внимание*\n\nтекст');
  });

  it("'all' → во все известные группы", async () => {
    repos.chats.setToggle(CHAT1, 'antilink', true);
    repos.chats.setToggle(CHAT2, 'antispam', true);
    const { result } = await engine.createAndMaybeSend({
      content: 'всем',
      targetJids: 'all',
      mentionAll: false,
      pinMessage: false,
      schedule: null,
    });
    expect(result?.sent).toBe(2);
    expect(gw.sent.map((s) => s.chatJid).sort()).toEqual([CHAT1, CHAT2]);
  });

  it('mention_all: JID участников в mentions, текст БЕЗ @ (LID- и PN-формы)', async () => {
    gw.participants.set(CHAT1, ['79001112233@s.whatsapp.net', '1029384756@lid']);
    await engine.createAndMaybeSend({
      content: 'всем привет',
      targetJids: [CHAT1],
      mentionAll: true,
      pinMessage: false,
      schedule: null,
    });
    expect(gw.sent[0]!.mentions).toEqual(['79001112233@s.whatsapp.net', '1029384756@lid']);
    expect(gw.sent[0]!.text).not.toContain('@79001112233');
    expect(gw.sent[0]!.text).not.toContain('@1029384756');
  });

  it('mention_all при сбое метаданных — шлём без упоминаний, не падаем', async () => {
    gw.failParticipants = true;
    const { result } = await engine.createAndMaybeSend({
      content: 'текст',
      targetJids: [CHAT1],
      mentionAll: true,
      pinMessage: false,
      schedule: null,
    });
    expect(result?.sent).toBe(1);
    expect(gw.sent[0]!.mentions).toBeUndefined();
  });

  it('pin_message: закрепляем отправленное; сбой пина не роняет отправку', async () => {
    gw.failPin = true;
    const { result } = await engine.createAndMaybeSend({
      content: 'закрепи меня',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: true,
      schedule: null,
    });
    expect(result?.sent).toBe(1); // отправка прошла
    expect(gw.pinned).toEqual([]); // pin не удался, но и не уронил ничего
  });

  it('pin_message: успешный пин по id отправленного сообщения', async () => {
    await engine.createAndMaybeSend({
      content: 'pin me',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: true,
      schedule: null,
    });
    expect(gw.pinned).toEqual([{ chatJid: CHAT1, messageId: 'fake-1' }]);
  });

  it('ошибка в одной группе не мешает остальным', async () => {
    repos.chats.setToggle(CHAT1, 'antilink', true);
    repos.chats.setToggle(CHAT2, 'antispam', true);
    const origSend = gw.sendText.bind(gw);
    gw.sendText = async (chat, text, mentions) => {
      if (chat === CHAT1) throw new Error('forbidden');
      return origSend(chat, text, mentions);
    };
    const { result } = await engine.createAndMaybeSend({
      content: 'x',
      targetJids: 'all',
      mentionAll: false,
      pinMessage: false,
      schedule: null,
    });
    expect(result?.sent).toBe(1);
    expect(result?.failed).toEqual([{ chatJid: CHAT1, error: 'forbidden' }]);
  });

  it('каждая отправка пишется в журнал модерации', async () => {
    await engine.createAndMaybeSend({
      title: 'Новость',
      content: 'текст',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: false,
      schedule: null,
    });
    const logs = repos.adminLog.latest();
    expect(logs[0]).toMatchObject({ chatJid: CHAT1, kind: 'announce', detail: 'Новость' });
  });
});

describe('AnnouncementEngine: расписания', () => {
  it('регулярное объявление создаётся active и НЕ отправляется сразу', async () => {
    const { id, result } = await engine.createAndMaybeSend({
      content: 'ежедневное',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: false,
      schedule: { time: '12:00', days: [] },
    });
    expect(result).toBeNull();
    expect(repos.announcements.get(id)!.status).toBe('active');
    expect(gw.sent).toEqual([]);
  });

  it('tick отправляет, когда время пришло; не отправляет раньше и не дважды в день', async () => {
    const { id } = await engine.createAndMaybeSend({
      content: 'в полдень',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: false,
      schedule: { time: '12:00', days: [] },
    });
    await engine.tick(); // сейчас 10:00 — рано
    expect(gw.sent).toEqual([]);

    now = new Date(2026, 11, 16, 12, 5); // 12:05 — пора
    await engine.tick();
    expect(gw.sent).toHaveLength(1);
    expect(repos.announcements.get(id)!.status).toBe('active'); // регулярное остаётся активным

    await engine.tick(); // тот же день после слота — не дублируем
    expect(gw.sent).toHaveLength(1);

    now = new Date(2026, 11, 17, 12, 1); // завтра — снова пора
    await engine.tick();
    expect(gw.sent).toHaveLength(2);
  });

  it('создано после времени слота — первая отправка завтра, а не сразу', async () => {
    await engine.createAndMaybeSend({
      content: 'x', targetJids: [CHAT1], mentionAll: false, pinMessage: false,
      schedule: { time: '09:00', days: [] },
    });
    await engine.tick(); // сейчас 10:00
    now = new Date(2026, 11, 17, 8, 59);
    await engine.tick();
    expect(gw.sent).toEqual([]);
    now = new Date(2026, 11, 17, 9, 0);
    await engine.tick();
    expect(gw.sent).toHaveLength(1);
  });

  it.each([
    ['уже отправлялось раньше', true],
    ['ещё ни разу не отправлялось', false],
  ])('снято с паузы после времени слота (%s) — пропущенное не досылается, завтра уходит', async (_case, sentBefore) => {
    const sec = (d: Date): number => Math.floor(d.getTime() / 1000);
    const { id } = await engine.createAndMaybeSend({
      content: 'x', targetJids: [CHAT1], mentionAll: false, pinMessage: false,
      schedule: { time: '12:00', days: [] },
    });
    if (sentBefore) {
      now = new Date(2026, 11, 16, 12, 0);
      await engine.tick();
    }
    const before = sentBefore ? 1 : 0;
    expect(gw.sent).toHaveLength(before);

    repos.announcements.setStatus(id, 'paused');
    now = new Date(2026, 11, 18, 15, 0); // на паузе прошли слоты 17-го и 18-го
    await engine.tick();
    repos.announcements.resume(id, 'active', sec(now));
    await engine.tick();
    expect(gw.sent).toHaveLength(before);

    now = new Date(2026, 11, 19, 12, 0);
    await engine.tick();
    expect(gw.sent).toHaveLength(before + 1);
  });

  it('снято с паузы до времени слота — уходит сегодня по расписанию', async () => {
    const { id } = await engine.createAndMaybeSend({
      content: 'x', targetJids: [CHAT1], mentionAll: false, pinMessage: false,
      schedule: { time: '12:00', days: [] },
    });
    repos.announcements.setStatus(id, 'paused');
    now = new Date(2026, 11, 18, 11, 0);
    repos.announcements.resume(id, 'active', Math.floor(now.getTime() / 1000));
    await engine.tick();
    expect(gw.sent).toEqual([]);
    now = new Date(2026, 11, 18, 12, 0);
    await engine.tick();
    expect(gw.sent).toHaveLength(1);
  });

  it('paused не отправляется; resume возобновляет', async () => {
    const { id } = await engine.createAndMaybeSend({
      content: 'x',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: false,
      schedule: { time: '09:00', days: [] },
    });
    repos.announcements.setStatus(id, 'paused');
    now = new Date(2026, 11, 17, 10, 0); // завтра, 10:00 > 09:00, но paused
    await engine.tick();
    expect(gw.sent).toEqual([]);
    repos.announcements.setStatus(id, 'active');
    await engine.tick();
    expect(gw.sent).toHaveLength(1);
  });

  it('flushPending догоняет разовые, созданные офлайн', async () => {
    repos.announcements.create({
      content: 'создано в standalone-панели',
      targetJids: [CHAT1],
      mentionAll: false,
      pinMessage: false,
      schedule: null,
    });
    await engine.flushPending();
    expect(gw.sent).toHaveLength(1);
    expect(repos.announcements.list()[0]!.status).toBe('sent');
  });
});
