import type { Event } from './types';

export interface ReplayState {
  op: number;
  variables: Record<string, number>;
  callStack: string[];
  lastEvent: Event | null;
  lastCondition: { expr: string; result: boolean; fn: string } | null;
}

export function replay(events: readonly Event[], op: number): ReplayState {
  if (!Number.isFinite(op)) {
    throw new RangeError('op must be a finite number.');
  }

  const state = createInitialState();
  for (const event of events) {
    if (event.op <= op) {
      applyEvent(state, event);
    }
  }
  state.op = op;
  return state;
}

export function replayAll(events: readonly Event[]): ReplayState[] {
  const state = createInitialState();
  const states = [copyState(state)];
  for (const event of events) {
    applyEvent(state, event);
    state.op = event.op;
    states.push(copyState(state));
  }
  return states;
}

function createInitialState(): ReplayState {
  return {
    op: 0,
    variables: {},
    callStack: [],
    lastEvent: null,
    lastCondition: null,
  };
}

function applyEvent(state: ReplayState, event: Event): void {
  switch (event.type) {
    case 'assign':
      state.variables[event.name] = event.value;
      break;
    case 'enter':
      state.callStack.push(event.fn);
      break;
    case 'exit': {
      const frameIndex = state.callStack.lastIndexOf(event.fn);
      if (frameIndex >= 0) {
        state.callStack.splice(frameIndex, 1);
      }
      break;
    }
    case 'cond':
      state.lastCondition = { expr: event.expr, result: event.result, fn: event.fn };
      break;
    case 'iteration':
      break;
  }
  state.lastEvent = event;
  state.op = event.op;
}

function copyState(state: ReplayState): ReplayState {
  return {
    op: state.op,
    variables: { ...state.variables },
    callStack: [...state.callStack],
    lastEvent: state.lastEvent,
    lastCondition: state.lastCondition ? { ...state.lastCondition } : null,
  };
}