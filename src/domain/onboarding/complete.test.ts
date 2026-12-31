import { SCREENING_QUESTIONS, type ScreeningAnswers } from '../profile/screening';
import { completeAnswers } from './complete';
import type { OnboardingAnswers } from './steps';

const allNo = Object.fromEntries(
  SCREENING_QUESTIONS.map((q) => [q.key, false]),
) as ScreeningAnswers;
const full: OnboardingAnswers = {
  name: 'Ana',
  birthDate: '1990-05-20',
  heightCm: 165,
  weightKg: 62.5,
  sex: null,
  goal: 'strength',
  level: 'beginner',
  daysPerWeek: 3,
  sessionMinutes: 45,
  trainingStyle: 'balanced',
  priorityMuscleIds: [],
  limitations: [],
  environment: { name: 'Casa', type: 'home', equipment: [] },
  consentAcceptedAt: '2027-03-10T12:00:00.000Z',
  screening: allNo,
};

describe('respostas completas', () => {
  it('ONB-09: com todos os passos e a triagem, estão completas', () => {
    expect(completeAnswers(full)).toMatchObject({ name: 'Ana', screening: allNo });
  });

  it.each([
    'name',
    'birthDate',
    'heightCm',
    'weightKg',
    'sex',
    'goal',
    'level',
    'daysPerWeek',
    'sessionMinutes',
    'trainingStyle',
    'priorityMuscleIds',
    'limitations',
    'environment',
    'consentAcceptedAt',
  ] as const)('ONB-09: sem %s, não estão completas', (key) => {
    const { [key]: _removed, ...rest } = full;
    expect(completeAnswers(rest)).toBeNull();
  });

  it('ONB-09: com aceite, a triagem precisa das seis respostas', () => {
    expect(completeAnswers({ ...full, screening: { chest_pain: true } })).toBeNull();
    expect(completeAnswers({ ...full, screening: undefined })).toBeNull();
  });

  it('ONB-10: sem aceite, a triagem não entra, mesmo que haja respostas', () => {
    expect(
      completeAnswers({ ...full, consentAcceptedAt: null, screening: { chest_pain: true } }),
    ).toMatchObject({ consentAcceptedAt: null, screening: null });
  });
});
