import {
  DAY_OPTIONS,
  formatBirthDate,
  formatDecimal,
  isStepAnswered,
  maskBirthDate,
  parseBirthDate,
  parseDecimal,
  PROFILE_MESSAGES,
  SESSION_MINUTE_OPTIONS,
  validateProfileStep,
  type ProfileInput,
} from './validate';

const TODAY = '2027-03-10';
const valid: ProfileInput = {
  name: 'Ana',
  birthDate: '20/05/1990',
  heightCm: '165',
  weightKg: '62,5',
  sex: null,
};
const errorsOf = (input: Partial<ProfileInput>) => {
  const result = validateProfileStep({ ...valid, ...input }, TODAY);
  return result.ok ? {} : result.errors;
};

describe('passo dos dados', () => {
  it('ONB-07: dados válidos viram os valores do banco (data ISO, número com ponto)', () => {
    expect(validateProfileStep({ ...valid, name: '  Ana  ', sex: 'female' }, TODAY)).toEqual({
      ok: true,
      value: {
        name: 'Ana',
        birthDate: '1990-05-20',
        heightCm: 165,
        weightKg: 62.5,
        sex: 'female',
      },
    });
  });

  it.each([
    ['10/03/2009', true],
    ['11/03/2009', false],
    ['09/03/2009', true],
  ])('ONB-04: nascido em %s tem 18 anos em 10/03/2027? %s', (birthDate, allowed) => {
    expect(errorsOf({ birthDate }).birthDate).toBe(allowed ? undefined : PROFILE_MESSAGES.underage);
  });

  it('ONB-04: a mensagem diz a idade mínima', () => {
    expect(PROFILE_MESSAGES.underage).toBe(
      'O Forja é para maiores de 18 anos. Confira a data de nascimento.',
    );
  });

  it.each([
    ['', PROFILE_MESSAGES.nameRequired],
    ['   ', PROFILE_MESSAGES.nameRequired],
    ['a'.repeat(101), PROFILE_MESSAGES.nameTooLong],
  ])('ONB-07: nome %j é recusado', (name, message) => {
    expect(errorsOf({ name }).name).toBe(message);
  });

  it('ONB-07: nome com 100 caracteres é aceito', () => {
    expect(errorsOf({ name: 'a'.repeat(100) }).name).toBeUndefined();
  });

  it.each(['1990-05-20', '20/5/1990', '31/04/1990', '29/02/2027', '00/01/1990', '20/13/1990', ''])(
    'ONB-07: data %j não é uma data DD/MM/AAAA que existe',
    (birthDate) => {
      expect(errorsOf({ birthDate }).birthDate).toBe(PROFILE_MESSAGES.birthDateFormat);
    },
  );

  it('ONB-07: 29/02 em ano bissexto é aceito; data depois de hoje, não', () => {
    expect(errorsOf({ birthDate: '29/02/2000' }).birthDate).toBeUndefined();
    expect(errorsOf({ birthDate: '11/03/2027' }).birthDate).toBe(PROFILE_MESSAGES.birthDateFuture);
  });

  it.each([
    ['49,9', false],
    ['50', true],
    ['172,5', true],
    ['260', true],
    ['260,1', false],
    ['172,55', false],
    ['abc', false],
    ['', false],
  ])('ONB-07: altura %j aceita? %s (50 a 260 cm, uma casa)', (heightCm, ok) => {
    expect(errorsOf({ heightCm }).heightCm).toBe(ok ? undefined : PROFILE_MESSAGES.height);
  });

  it.each([
    ['0', false],
    ['0,01', true],
    ['72,5', true],
    ['72.5', true],
    ['499,99', true],
    ['500', false],
    ['72,555', false],
    ['-1', false],
  ])('ONB-07: peso %j aceito? %s (maior que 0 e menor que 500 kg, duas casas)', (weightKg, ok) => {
    expect(errorsOf({ weightKg }).weightKg).toBe(ok ? undefined : PROFILE_MESSAGES.weight);
  });

  it('ONB-07: sexo é opcional', () => {
    expect(validateProfileStep({ ...valid, sex: undefined }, TODAY)).toMatchObject({
      ok: true,
      value: { sex: null },
    });
  });

  it('ONB-07: mostra todos os erros de uma vez', () => {
    expect(Object.keys(errorsOf({ name: '', birthDate: '', heightCm: '', weightKg: '' }))).toEqual([
      'name',
      'birthDate',
      'heightCm',
      'weightKg',
    ]);
  });
});

describe('campos com formato', () => {
  it('ONB-07: a data vai e volta entre DD/MM/AAAA e o formato do banco', () => {
    expect(parseBirthDate(' 20/05/1990 ')).toBe('1990-05-20');
    expect(formatBirthDate('1990-05-20')).toBe('20/05/1990');
  });

  it.each([
    ['2', '2'],
    ['2005', '20/05'],
    ['20051990', '20/05/1990'],
    ['20/05/19901', '20/05/1990'],
    ['20a05', '20/05'],
  ])('ONB-07: digitar %j mostra %j', (typed, shown) => {
    expect(maskBirthDate(typed)).toBe(shown);
  });

  it('ONB-07: número com vírgula vai e volta', () => {
    expect(parseDecimal('72,5', 2)).toBe(72.5);
    expect(parseDecimal('72,5', 0)).toBeNull();
    expect(parseDecimal('72', 0)).toBe(72);
    expect(formatDecimal(72.5)).toBe('72,5');
    expect(formatDecimal(165)).toBe('165');
  });
});

describe('passos de escolha', () => {
  it('ONB-08: dias de 1 a 6 e duração entre 20 e 120 minutos (decisão 74)', () => {
    expect(DAY_OPTIONS).toEqual([1, 2, 3, 4, 5, 6]);
    expect(SESSION_MINUTE_OPTIONS).toEqual([20, 30, 45, 60, 75, 90, 120]);
  });

  it('ONB-08: objetivo, nível, dias, duração e estilo precisam de resposta', () => {
    for (const step of ['goal', 'level', 'days', 'duration', 'style'] as const) {
      expect(isStepAnswered(step, {})).toBe(false);
    }
    const answers = {
      goal: 'strength',
      level: 'beginner',
      daysPerWeek: 3,
      sessionMinutes: 45,
      trainingStyle: 'balanced',
    } as const;
    for (const step of ['goal', 'level', 'days', 'duration', 'style'] as const) {
      expect(isStepAnswered(step, answers)).toBe(true);
    }
  });

  it('ONB-08: músculos prioritários são opcionais', () => {
    expect(isStepAnswered('priorities', {})).toBe(true);
  });

  it('ONB-08: nas limitações, "nenhuma" vale, mas não responder não', () => {
    expect(isStepAnswered('limitations', {})).toBe(false);
    expect(isStepAnswered('limitations', { limitations: [] })).toBe(true);
    expect(isStepAnswered('limitations', { limitations: ['knee'] })).toBe(true);
  });
});
