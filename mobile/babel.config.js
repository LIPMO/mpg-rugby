// Typographie française posée à la compilation : jamais de « ! », « ? » ou d'emoji seul en début de ligne.
// Le code garde des espaces normales ; les textes affichés reçoivent des espaces insécables.
const EMOJI = '(?:\\p{Extended_Pictographic}(?:\\uFE0F|\\u200D\\p{Extended_Pictographic})*)';
const RULES = [
  [/(?<=\S|^) ([!?;:»])(?=\s|$|[)”"’.,…])/gu, '\u00a0$1'],
  [/« /g, '«\u00a0'],
  [/(\p{L})'(?=\p{L})/gu, '$1’'],
  [/Mon Brémus/g, 'Mon\u00a0Brémus'],
  [new RegExp(`(\\p{L}|[.!?…»)]) (${EMOJI}+)$`, 'gmu'), '$1\u00a0$2'],
  [new RegExp(`^(\\s*${EMOJI}) (?=\\p{L})`, 'gmu'), '$1\u00a0'],
];
const fix = (text) => RULES.reduce((t, [from, to]) => t.replace(from, to), text);

function insecables() {
  return {
    name: 'insecables',
    visitor: {
      Program(program, state) {
        if (/node_modules/.test(state.filename ?? '')) return;
        program.traverse({
          'StringLiteral|JSXText'(path) {
            const value = fix(path.node.value);
            if (value === path.node.value) return;
            path.node.value = value;
            path.node.extra = undefined;
          },
          TemplateElement(path) {
            const { raw, cooked } = path.node.value;
            path.node.value = { raw: fix(raw), cooked: cooked == null ? cooked : fix(cooked) };
          },
        });
      },
    },
  };
}

module.exports = (api) => {
  api.cache(true);
  return { presets: ['expo/internal/babel-preset'], plugins: [insecables] };
};
