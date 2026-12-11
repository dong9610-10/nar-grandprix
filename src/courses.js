// Course list. Every course runs on the same world map, but each one changes how the race plays:
// lap count, which agility pieces are out, what lies on the road, how fast the AI runs, and which shortcut is open.
// A new course only needs an entry here (and, if it has one, a shortcut in shortcuts.js); records are kept per course id.
export const COURSES = {
  walk: {
    n: '나르의 동네 산책길', tag: '입문', laps: 2, sc: 'park', hurdles: 'none', ai: 0.97, treats: 'walk',
    d: '허들 없는 2바퀴 산책. 길 위에 간식이 잔뜩 있어서 뼈다귀 질주를 자주 쓸 수 있어요.',
    scHint: '공원 잔디 지름길: 물웅덩이를 점프로 건너면 이득, 빠지면 첨벙!',
  },
  gp: {
    n: '나르 그랑프리', tag: '기본', laps: 3, sc: 'lake', hurdles: 'base', ai: 1, treats: 'base',
    d: '허들·점프대·아이템이 모두 나오는 원래 코스.',
    scHint: '호숫가 오솔길: 가운데 통나무를 점프로 넘어야 해요.',
  },
  sports: {
    n: '멍멍 운동회', tag: '점프', laps: 3, sc: 'hill', hurdles: 'many', ai: 1, treats: 'base', perfect: true,
    d: '허들이 3배! 허들 바로 앞에서 점프하면 "퍼펙트 점프"로 크게 빨라져요.',
    scHint: '언덕 통나무길: 통나무 2개를 연속으로 넘어야 해요.',
  },
};
export const COURSE_IDS = ['walk', 'gp', 'sports'];
export const courseOf = id => COURSES[id] || COURSES.gp;
