import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { test } from 'node:test';
import {
  manualCandidate,
  placeAttachment,
  removeDraftParts,
} from '../../src/pages/admin/importWorkspaceDraft.ts';
import { csvExportRows } from '../../src/pages/admin/importWorkspaceExport.ts';
import { singleAnswerQuestions } from '../../src/pages/learner/singleAnswerQuestions.ts';

test('same gallery image has independent placement/order in each subquestion', () => {
  const row = manualCandidate([]);
  row.attachments = placeAttachment(row, 'a', null, undefined, 1);
  row.attachments = placeAttachment(row, 'a', null, undefined, 2);
  row.attachments = placeAttachment(row, 'b', null, undefined, 1);
  row.attachments = placeAttachment(row, 'b', null, 'a', 1);
  assert.deepEqual(
    row.attachments
      .filter((i) => i.sub_question_number === 1)
      .map((i) => i.galleryId),
    ['b', 'a'],
  );
  assert.equal(
    row.attachments.filter((i) => i.sub_question_number === 2).length,
    1,
  );
});

test('deleting a middle subquestion removes its images and renumbers stored and pending scopes', () => {
  const row = manualCandidate([]);
  row.question.sub_questions = [1, 2, 3].map((number) => ({
    number,
    text: '架空問題',
  }));
  row.question.blanks = [1, 2, 3].map((number) => ({
    label: String(number),
    correct_answer: '架空解答',
    alt_answers: [],
    sub_question_number: number,
  }));
  row.base_images = {
    problem: [1, 2, 3].map((number) => ({
      image_path: `images/${number}.png`,
      sub_question_number: number,
    })),
    answers: {},
  };
  row.attachments = [1, 2, 3].map((number) => ({
    galleryId: String(number),
    target_label: null,
    sub_question_number: number,
  }));
  const result = removeDraftParts(row, ['2'], 2);
  assert.deepEqual(
    result.base_images.problem.map((i) => [
      i.image_path,
      i.sub_question_number,
    ]),
    [
      ['images/1.png', 1],
      ['images/3.png', 2],
    ],
  );
  assert.deepEqual(
    result.attachments.map((i) => [i.galleryId, i.sub_question_number]),
    [
      ['1', 1],
      ['3', 2],
    ],
  );
  assert.equal(row.base_images.problem.length, 3);
});

test('CSV request preserves scope for stored and unsaved problem images', () => {
  const row = manualCandidate([]);
  row.question.text = '架空の前文';
  row.question.sub_questions[0].text = '架空問題';
  row.question.blanks[0].correct_answer = '架空解答';
  row.base_images = {
    problem: [{ image_path: 'images/stored.png', sub_question_number: 1 }],
    answers: {},
  };
  row.attachments = [
    { galleryId: 'new', target_label: null, sub_question_number: 1 },
  ];
  const result = csvExportRows([row], {}, [
    { id: 'new', file: new File(['x'], 'new.png') },
  ]);
  assert.deepEqual(result[0].question.images, [
    { image_path: 'images/stored.png', sub_question_number: 1 },
    { image_path: 'images/new.png', sub_question_number: 1 },
  ]);
});

test('learning includes common images plus only the current subquestion images', () => {
  const images = [
    { url: 'common' },
    { url: 'one', sub_question_number: 1 },
    { url: 'two', sub_question_number: 2 },
  ];
  const result = singleAnswerQuestions([
    {
      images,
      blanks: [{ sub_question_number: 1 }, { sub_question_number: 2 }],
      sub_questions: [{ number: 1 }, { number: 2 }],
    },
  ]);
  assert.deepEqual(
    result.map((q) => q.images.map((i) => i.url)),
    [
      ['common', 'one'],
      ['common', 'two'],
    ],
  );
  assert.equal(images.length, 3);
});

test('cropping inserts beside its source without renumbering existing images or mutating them', async () => {
  const { insertCroppedImage, imageGalleryPage } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const gallery = Array.from({ length: 12 }, (_, index) => ({
    id: String(index),
  }));
  const next = insertCroppedImage(gallery, gallery[9], { id: 'cropped' });
  assert.deepEqual(
    next.slice(9, 12).map((image) => [image.id, image.displayName]),
    [
      ['9', '画像10'],
      ['cropped', '画像10（切取1）'],
      ['10', '画像11'],
    ],
  );
  assert.equal(imageGalleryPage(next, 2).items[0].id, 'cropped');
  assert.equal(gallery.length, 12);
  assert.equal(gallery[0].displayName, undefined);
});

test('repeated crops have distinct names and cropping a stored image still adds a named result', async () => {
  const { insertCroppedImage } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const once = insertCroppedImage(
    [{ id: 'original' }],
    { id: 'original' },
    { id: 'one' },
  );
  const twice = insertCroppedImage(once, once[1], { id: 'two' });
  assert.deepEqual(
    twice.map((image) => image.displayName),
    ['画像1', '画像1（切取1）', '画像1（切取2）'],
  );
  assert.equal(
    insertCroppedImage([], { id: 'stored' }, { id: 'new' })[0].displayName,
    '登録済み画像（切取1）',
  );
});

test('the same image can be an explanation and alternative without replacing the other placement', async () => {
  const { acceptSavedCandidate } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const row = manualCandidate([]);
  row.attachments = placeAttachment(row, 'image', '1');
  row.attachments = placeAttachment(
    row,
    'image',
    '1',
    undefined,
    null,
    'alternative',
  );
  assert.equal(row.attachments.length, 2);
  const saved = acceptSavedCandidate(row, {
    question_id: 1,
    version: 1,
    import_attachments: [
      { target_label: '1', image_path: 'images/a.png', purpose: 'explanation' },
      { target_label: '1', image_path: 'images/a.png', purpose: 'alternative' },
    ],
  });
  assert.equal(saved.attachments[1].purpose, 'alternative');
  assert.equal(
    saved.attachments[0].image_path,
    saved.attachments[1].image_path,
  );
});

test('empty model answer and alternative image purpose survive CSV export preparation', () => {
  const row = manualCandidate([]);
  row.question.text = '架空前文';
  row.question.sub_questions[0].text = '架空問題';
  row.question.blanks[0].correct_answer = '';
  row.base_images = {
    problem: [],
    answers: { 1: [{ image_path: 'images/a.png', purpose: 'alternative' }] },
  };
  const result = csvExportRows([row], {}, []);
  assert.equal(result[0].question.blanks[0].correct_answer, '');
  assert.equal(result[0].question.blanks[0].images[0].purpose, 'alternative');
});
