import { describe, expect, it } from 'vitest';
import { answerText, missingRequired, type ExitQuestion } from '../exitInterviewApi';

const q = (over: Partial<ExitQuestion>): ExitQuestion => ({
  fieldCode: 'f', label: 'Câu', controlType: 'TEXT', required: false, displayOrder: 10, options: [], ...over,
});

describe('exit interview — hiển thị câu trả lời theo ảnh chụp câu hỏi', () => {
  const radio = q({ fieldCode: 'reason', controlType: 'RADIO', options: [{ code: 'PAY', label: 'Thu nhập' }, { code: 'GROWTH', label: 'Phát triển' }] });

  it('đổi mã lựa chọn sang nhãn, không phân biệt hoa thường', () => {
    expect(answerText(radio, 'pay')).toBe('Thu nhập');
    expect(answerText({ ...radio, controlType: 'MULTISELECT' }, ['PAY', 'GROWTH'])).toBe('Thu nhập, Phát triển');
  });

  it('Có/Không, ngày, trống', () => {
    expect(answerText(q({ controlType: 'BOOLEAN' }), false)).toBe('Không');
    expect(answerText(q({ controlType: 'DATE' }), '2026-11-27')).toBe('27/11/2026');
    expect(answerText(radio, undefined)).toBe('—');
    expect(answerText(radio, [])).toBe('—');
  });

  it('mã lựa chọn không còn trong ảnh chụp thì hiện nguyên mã', () => {
    expect(answerText(radio, 'OLD')).toBe('OLD');
  });
});

describe('exit interview — câu bắt buộc còn thiếu', () => {
  const questions = [
    q({ fieldCode: 'a', required: true }),
    q({ fieldCode: 'b', required: true, controlType: 'BOOLEAN' }),
    q({ fieldCode: 'c', required: true, controlType: 'MULTISELECT' }),
    q({ fieldCode: 'd' }),
  ];

  it('false của Có/Không là đã trả lời; chuỗi rỗng / mảng rỗng là chưa', () => {
    expect(missingRequired(questions, { a: '', b: false, c: [] })).toEqual(['a', 'c']);
    expect(missingRequired(questions, { a: 'x', b: true, c: ['X'] })).toEqual([]);
  });
});
