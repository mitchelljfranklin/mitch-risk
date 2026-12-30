export function createSerialTaskQueue(): <Result>(
  task: () => Promise<Result>,
) => Promise<Result> {
  let tail: Promise<void> = Promise.resolve();

  return <Result>(task: () => Promise<Result>): Promise<Result> => {
    const result = tail.then(task, task);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
}
