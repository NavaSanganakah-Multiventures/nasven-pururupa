import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_SKILLS,
  getSkillById,
  matchSkillsBySlashQuery,
  parseSceneCards,
} from './skills';

test('skills: paid/GPU skills stay disabled by default', () => {
  const video = getSkillById('video_gen');
  const voice = getSkillById('voice_clone');
  assert.equal(video.enabled, false);
  assert.equal(voice.enabled, false);
  assert.equal(voice.requiresConsent, true);
  assert.ok(BUILTIN_SKILLS.length >= 8);
});

test('skills: matches slash commands accurately', () => {
  assert.equal(matchSkillsBySlashQuery('hello').length, 0);
  assert.equal(matchSkillsBySlashQuery('/').length, BUILTIN_SKILLS.length);
  const scriptMatches = matchSkillsBySlashQuery('/scr');
  assert.ok(scriptMatches.some((s) => s.id === 'script'));
  const extractMatches = matchSkillsBySlashQuery('/ext');
  assert.ok(extractMatches.some((s) => s.id === 'extract'));
});

test('skills: parses Hindi and English scene cards from AI script text', () => {
  const sample = `**सीन 1: शुरुआत**
एक चमकदार सुबह में क्रिएटर लैपटॉप खोलता है।

**सीन 2: समाधान**
AI कुछ ही सेकंड में साफ़ स्क्रिप्ट और सबटाइटल तैयार करता है।`;

  const cards = parseSceneCards(sample);
  assert.equal(cards.length, 2);
  assert.equal(cards[0].index, 1);
  assert.equal(cards[0].title, 'शुरुआत');
  assert.match(cards[1].content, /स्क्रिप्ट/);

  assert.deepEqual(parseSceneCards('यह सामान्य पैराग्राफ़ है।'), []);
});
