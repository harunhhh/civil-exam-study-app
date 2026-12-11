import { URL } from 'node:url';
import fs from 'node:fs';
import * as React from 'react';
import { production } from './ast-test-helpers.mjs';

// Evaluate the real extracted actions with the same explicit dependencies as the
// controller. Tests choose the actual view they inspect; no concatenated source.
const base = 'pages/admin/question-workspace/';
const controller = production(`${base}useQuestionWorkspace.ts`);
const model = production(`${base}workspaceModel.ts`);
const functions = new Map();
for (const file of fs.readdirSync(
  new URL(`../src/${base}actions/`, import.meta.url),
)) {
  const source = production(`${base}actions/${file}`);
  for (const node of source.nodes) {
    if (source.ts.isFunctionDeclaration(node) && node.name)
      functions.set(node.name.text, source);
  }
}
const controls = production(`${base}components/WorkspaceControls.tsx`);
const fileInput = production('components/ui/FileInput.tsx');
const Button = production('components/ui/Button.tsx').fn('Button', { React });
// ファイル欄の「選択解除」は共通の部品。画面と同じ本物の実装を使う
const FileSelectionList = fileInput.fn('FileSelectionList', { React, Button });
const sharedControls = {
  Button,
  Input: production('components/ui/Input.tsx').fn('Input', { React }),
  FileInput: fileInput.fn('FileInput', { React, Button, FileSelectionList }),
  FileSelectionList,
};
const nativeControls = Object.fromEntries(
  ['WorkspaceButton', 'WorkspaceInput', 'WorkspaceFileInput'].map((name) => [
    name,
    controls.fn(name, { React, ...sharedControls }),
  ]),
);
export function workspaceProduction(view = 'WorkspaceRecordsDialog') {
  const display = production(`${base}components/${view}.tsx`);
  return {
    ...display,
    evaluate: (node, context) =>
      display.evaluate(node, { ...nativeControls, ...context }),
    variable: (name, context) =>
      (model.declaration(name) ? model : controller).variable(name, context),
    fn(name, context) {
      if (
        ['firstExamAnswer', 'preparePreview', 'subQuestionSummary'].includes(
          name,
        )
      )
        return model.fn(name, context);
      if (name === 'ImportFilePicker')
        return production(`${base}components/WorkspaceFilePicker.tsx`).fn(
          'WorkspaceFilePicker',
          { ...nativeControls, FileSelectionList, ...context },
        );
      const source = functions.get(name);
      if (!source) throw new Error(`Workspace action not found: ${name}`);
      const action = source.fn(name, context);
      return (...args) => action(context, ...args);
    },
  };
}
