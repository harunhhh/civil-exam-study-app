import fs from 'node:fs';
import { URL } from 'node:url';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const ts = createRequire(new URL('../package.json', import.meta.url))(
  'typescript',
);

// 固定した実装の関数・JSXだけを評価し、ブラウザーや実APIを起動しない。
export function production(file) {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const nodes = [];
  function visit(node) {
    nodes.push(node);
    ts.forEachChild(node, visit);
  }
  visit(source);
  function evaluate(node, context) {
    assert(node, 'Production AST node not found');
    const text = ts
      .createPrinter({ removeComments: true })
      .printNode(ts.EmitHint.Unspecified, node, source)
      .replace(/^export\s+(?:default\s+)?/, '');
    const js = ts.transpileModule(`const value = (${text});`, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.None,
        jsx: ts.JsxEmit.React,
      },
    }).outputText;
    return new Function('context', `with(context){ ${js}; return value; }`)(
      context,
    );
  }
  const declaration = (name) =>
    nodes.find(
      (n) => ts.isVariableDeclaration(n) && n.name.getText(source) === name,
    );
  return {
    source,
    nodes,
    ts,
    evaluate,
    declaration,
    variable: (name, context) =>
      evaluate(declaration(name)?.initializer, context),
    fn: (name, context) =>
      evaluate(
        nodes.find((n) => ts.isFunctionDeclaration(n) && n.name?.text === name),
        context,
      ),
  };
}
