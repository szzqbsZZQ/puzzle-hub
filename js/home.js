/* 首页逻辑：加载统计数据 */

(async function init() {
  await initCommon();
  try {
    const stats = await getStats();
    $('statPuzzles').textContent = stats.puzzles;
    $('statChallenges').textContent = stats.challenges;
    $('statTeams').textContent = stats.teams;
    $('statPlayers').textContent = stats.players;
  } catch (e) {
    console.error('加载统计失败', e);
  }
})();
