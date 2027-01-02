/**
 * ログアウトしたあと、次に入った人の画面に前の団体の物が残らない（2027-01-02）。
 * 前は記録表だけを空にし、「取り消し」「やり直し」の控えが残っていて、次の人が「取り消し」を押すと前の団体の記録表が出た。
 * 履歴で開いていた記録も残り、次の人の履歴が「記録が見つかりません」で始まった。
 *
 *   npm test
 */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { ストアを用意する } = require('./helpers/storeHarness');

test('ログアウトすると、取り消し・やり直しの控えも、開いていた記録も空になる', () => {
  const { store } = ストアを用意する();
  const 店 = () => store.getState();
  store.setState({ activeGroupId: '100001', activeRole: 'group', isHydrated: true });
  const 盤面 = [{ id: 'x', name: '前の団体の人', marks: ['○', '', '', ''] }];
  store.setState({
    archers: 盤面,
    historyStack: [盤面, 盤面],
    redoStack: [盤面],
    historyViewMode: 'detail',
    selectedHistorySessionId: 's1',
    focusedMemberId: 'm1',
    activeArrowLocationEdit: { archerId: 'x', shotIndex: 0, currentMark: '○', arrowLocations: [] },
  });
  店().setAuth(null, null, null, null);
  店().setAuth('100002', 'group', null, null, '100002');
  店().undo();
  assert.deepEqual(店().archers, [], '取り消しで、前の団体の記録表が出た');
  店().redo();
  assert.deepEqual(店().archers, [], 'やり直しで、前の団体の記録表が出た');
  assert.equal(店().historyViewMode, 'list');
  assert.equal(店().selectedHistorySessionId, null);
  assert.equal(店().focusedMemberId, null);
  assert.equal(店().activeArrowLocationEdit, null);
  店().stopPeriodicSync?.();
});
