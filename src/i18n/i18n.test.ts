import fs from 'fs';
import path from 'path';
import ts from 'typescript';
import { EN } from './en';
import { getLang, t, tn } from './index';

// Textes passés à t() / tn() (arguments littéraux) dans tout src.
function literalKeys(): Map<string, string> {
  const keys = new Map<string, string>();
  const walk = (dir: string) => fs.readdirSync(dir).forEach((name) => {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) { walk(full); return; }
    if (!/\.(ts|tsx)$/.test(name) || /\.test\./.test(name) || full.endsWith(path.join('i18n', 'en.ts'))) return;
    const source = ts.createSourceFile(full, fs.readFileSync(full, 'utf8'), ts.ScriptTarget.Latest, true, name.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && (node.expression.text === 't' || node.expression.text === 'tn')) {
        const args = node.expression.text === 'tn' ? node.arguments.slice(1, 3) : node.arguments.slice(0, 1);
        args.forEach((arg) => { if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) keys.set(arg.text, path.relative(process.cwd(), full)); });
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  });
  walk(path.join(__dirname, '..'));
  return keys;
}

test('every interface text has an English translation', () => {
  const missing = Array.from(literalKeys()).filter(([key]) => !(key in EN)).map(([key, file]) => `${file}: ${key}`);
  expect(missing).toEqual([]);
});

test('translations keep the same placeholders', () => {
  const names = (text: string) => (text.match(/\{\w+\}/g) || []).sort().join(',');
  const broken = Object.entries(EN).filter(([fr, en]) => names(fr) !== names(en)).map(([fr]) => fr);
  expect(broken).toEqual([]);
});

test('t falls back to French and fills placeholders', () => {
  expect(getLang()).toBe('fr');
  expect(t('{n} posts sélectionnés', { n: 3 })).toBe('3 posts sélectionnés');
  expect(t('Texte sans traduction')).toBe('Texte sans traduction');
  expect(tn(1, '{n} jour', '{n} jours')).toBe('1 jour');
  expect(tn(0, '{n} jour', '{n} jours')).toBe('0 jour');
  expect(tn(4, '{n} jour', '{n} jours')).toBe('4 jours');
});
