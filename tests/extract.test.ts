import { describe, expect, it } from 'vitest';
import { extractText, getMentions, getQuotedParticipant, unwrapMessage } from '../src/wa/extract.js';

describe('extractText', () => {
  it('conversation', () => {
    expect(extractText({ message: { conversation: 'привет' } })).toBe('привет');
  });

  it('extendedTextMessage', () => {
    expect(extractText({ message: { extendedTextMessage: { text: 'со ссылкой' } } })).toBe('со ссылкой');
  });

  it('подписи к медиа', () => {
    expect(extractText({ message: { imageMessage: { caption: 'фото' } } })).toBe('фото');
    expect(extractText({ message: { videoMessage: { caption: 'видео' } } })).toBe('видео');
    expect(extractText({ message: { documentMessage: { caption: 'файл' } } })).toBe('файл');
  });

  it('разворачивает ephemeralMessage', () => {
    const raw = { message: { ephemeralMessage: { message: { conversation: 'скрытое' } } } };
    expect(extractText(raw)).toBe('скрытое');
  });

  it('разворачивает viewOnce внутри ephemeral (двойная вложенность)', () => {
    const raw = {
      message: {
        ephemeralMessage: { message: { viewOnceMessage: { message: { imageMessage: { caption: 'разовое' } } } } },
      },
    };
    expect(extractText(raw)).toBe('разовое');
  });

  it('разворачивает documentWithCaptionMessage', () => {
    const raw = {
      message: { documentWithCaptionMessage: { message: { documentMessage: { caption: 'документ' } } } },
    };
    expect(extractText(raw)).toBe('документ');
  });

  it('отредактированное сообщение (protocolMessage.editedMessage)', () => {
    const raw = { message: { protocolMessage: { editedMessage: { conversation: 'исправлено' } } } };
    expect(extractText(raw)).toBe('исправлено');
  });

  it('медиа без подписи — пустая строка', () => {
    expect(extractText({ message: { imageMessage: { mimetype: 'image/jpeg' } } })).toBe('');
  });

  it('мусор на входе — пустая строка, без падений', () => {
    expect(extractText(null)).toBe('');
    expect(extractText({})).toBe('');
    expect(extractText({ message: null })).toBe('');
    expect(extractText('строка')).toBe('');
  });
});

describe('unwrapMessage', () => {
  it('без обёрток возвращает сообщение как есть', () => {
    const msg = { conversation: 'x' };
    expect(unwrapMessage({ message: msg })).toEqual(msg);
  });
  it('без message — null', () => {
    expect(unwrapMessage({})).toBeNull();
  });
});

describe('getMentions', () => {
  it('из extendedTextMessage.contextInfo', () => {
    const raw = {
      message: {
        extendedTextMessage: {
          text: '@79001112233 привет',
          contextInfo: { mentionedJid: ['79001112233@s.whatsapp.net'] },
        },
      },
    };
    expect(getMentions(raw)).toEqual(['79001112233@s.whatsapp.net']);
  });

  it('из imageMessage.contextInfo (упоминания в подписи)', () => {
    const raw = {
      message: { imageMessage: { caption: '@1 @2', contextInfo: { mentionedJid: ['1@s.whatsapp.net', '2@s.whatsapp.net'] } } },
    };
    expect(getMentions(raw)).toHaveLength(2);
  });

  it('сквозь ephemeral-обёртку', () => {
    const raw = {
      message: {
        ephemeralMessage: {
          message: { extendedTextMessage: { text: '@1', contextInfo: { mentionedJid: ['1@s.whatsapp.net'] } } },
        },
      },
    };
    expect(getMentions(raw)).toEqual(['1@s.whatsapp.net']);
  });

  it('нет упоминаний — пустой массив', () => {
    expect(getMentions({ message: { conversation: 'без упоминаний' } })).toEqual([]);
    expect(getMentions(null)).toEqual([]);
  });
});

describe('getQuotedParticipant', () => {
  it('автор цитаты из contextInfo.participant', () => {
    const raw = {
      message: {
        extendedTextMessage: {
          text: 'ответ',
          contextInfo: { participant: '79001112233@s.whatsapp.net', quotedMessage: { conversation: 'исходное' } },
        },
      },
    };
    expect(getQuotedParticipant(raw)).toBe('79001112233@s.whatsapp.net');
  });

  it('нет цитаты — null', () => {
    expect(getQuotedParticipant({ message: { conversation: 'x' } })).toBeNull();
  });
});
