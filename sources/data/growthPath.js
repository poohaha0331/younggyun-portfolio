// Growth path (성장 산책길): one straight road from summer to winter, far south of the park and not on the map.
// The texts of the three signs are here: change them and the signs change.
export default {
    z: 260, from: - 34, to: 31,                                          // the road, left to right
    fall: [ - 8, - 2 ], winter: [ 16, 22 ],                              // where the next season begins (x, over a few metres)
    start: { x: - 29, z: 260.6, rotation: 0 },
    finish: 24.5,                                                        // from here on the way back is offered
    wait: 10,                                                            // seconds
    title: { text: '성장 산책길', x: - 31.2 },
    end: { text: '수료', x: 25.2 },
    signs: [
        { x: - 14.5, project: 'fitbti', season: 'summer', when: '7월', tag: '첫 미니 프로젝트', title: 'FIT-BTI', lines: [ '운동 성향 테스트', '팀 초코파이썬 · 4명' ], learn: '서툴러도 함께 끝까지 만들었어요', tint: '#4f8f4a', image: 'portfolio/fitbti-app.webp' },
        { x: 0, project: 'ownhome', season: 'fall', when: '8~9월', tag: '프론트엔드 담당', title: '오운홈', lines: [ '홈트레이닝 웹', '팀 내손을JAVA · 5명' ], learn: '쓰기 편한 화면을 고민했어요', tint: '#c9692a', image: 'portfolio/ownhome-mockup.webp' },
        { x: 13, project: 'halo', season: 'fall', when: '10~12월', tag: '화면 시안 개선', title: 'HALO', lines: [ '근로자 안전 서비스', '팀 세세한 영재 · 5명' ], learn: '급할 때도 한눈에 보이게 다듬었어요', tint: '#b84a36', image: 'portfolio/halo-factory.webp' },
    ],
}
