class TaskManager {
  constructor(maxParallel) {
    this.maxParallel = maxParallel;
    this.tasks = new Map();
    this.runningCount = 0;
    this.taskCounter = 0;
  }

  addTask = (task, priority, dependencies = [], timeout) => {
    const id = `Задача ${++this.taskCounter}`;
      for (const depId of dependencies) {
      if (!this.tasks.has(depId)) {
        throw new Error(`Зависимость ${depId} не найдена для задачи ${id}`);
      }
    }

    const newTask = {
      id,
      task,
      priority,
      dependencies,
      dependents: new Set(),
      timeout,
      status: 'pending',
      cancelRequested: false,
      timerId: null,
      runningPromise: null,
    };

    this.tasks.set(id, newTask);
    for (const depId of dependencies) {
      this.tasks.get(depId).dependents.add(id);
    }
    return id;
  }

  changePriority = (id, newPriority) => {
    const task = this.tasks.get(id);
    if (!task) throw new Error(`Задача ${id} не найдена26`);
    task.priority = newPriority;
  }

  cancelTaskAndDependents = (id) => {
    const task = this.tasks.get(id);
    if (!task) return;
    if (['completed', 'failed', 'canceled', 'timeout'].includes(task.status)) return;

    task.cancelRequested = true;

    if (task.status === 'running' && task.timerId) {
      clearTimeout(task.timerId);
      task.timerId = null;
    }

    if (task.status === 'pending' || task.status === 'running') {
      task.status = 'canceled';
    }

    for (const depId of task.dependents) {
      this.cancelTaskAndDependents(depId);
    }
  }

  getStatus = () => {
    const result = {};
    for (const [id, task] of this.tasks.entries()) {
      result[id] = task.status;
    }
    return result;
  }

  executeTasks = () => {
    return new Promise((resolve, reject) => {
      if (this.tasks.size === 0) {
        resolve();
        return;
      }

      const tryNext = () => {
        if (this.runningCount === 0 && this.allTasksDoneOrSkipped()) {
          resolve();
          return;
        }

        while (this.runningCount < this.maxParallel) {
          const nextTask = this.getNextReadyTask();
          if (!nextTask) break;
          this.runTask(nextTask)
            .then(() => {
              tryNext();
            })
            .catch(() => {
              tryNext();
            });
        }
      };
      tryNext();
    });
  }

  allTasksDoneOrSkipped = () => {
    for (const task of this.tasks.values()) {
      if (task.status === 'pending' || task.status === 'running') {
        return false;
      }
    }
    return true;
  }

  getNextReadyTask = () => {
    const candidates = [...this.tasks.values()].filter(task => {
      if (task.status !== 'pending') return false;
      if (task.cancelRequested) return false;
      return task.dependencies.every(depId => {
        const dep = this.tasks.get(depId);
        return dep && dep.status === 'completed';
      });
    });
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => b.priority - a.priority);
    return candidates[0];
  }

  async runTask(taskInfo)  {
    this.runningCount++;
    taskInfo.status = 'running';

    const onTimeout = () => {
      if (taskInfo.status === 'running') {
        taskInfo.status = 'timeout';
        taskInfo.cancelRequested = true;
        this.cancelTaskAndDependents(taskInfo.id);
      }
    };

    let timeoutId = null;
    try {
      if (taskInfo.timeout != null) {
        timeoutId = setTimeout(onTimeout, taskInfo.timeout);
        taskInfo.timerId = timeoutId;
      }
      taskInfo.runningPromise = taskInfo.task();
      await taskInfo.runningPromise;
      if (taskInfo.cancelRequested && taskInfo.status !== 'timeout') {
        taskInfo.status = 'canceled';
      } else if (taskInfo.status !== 'timeout') {
        taskInfo.status = 'completed';
      }
    } catch (e) {
      if (taskInfo.cancelRequested && taskInfo.status !== 'timeout') {
        taskInfo.status = 'canceled';
      } else if (taskInfo.status !== 'timeout') {
        taskInfo.status = 'failed';
      }
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        taskInfo.timerId = null;
      }
      this.runningCount--;
    }
  }
}


const taskManager = new TaskManager(2);

const task1 = taskManager.addTask(async () => {
  console.log('Выполнение задачи 1');
  await new Promise(resolve => setTimeout(resolve, 2000));
  console.log('Задача 1 завершена');
}, 2); 

const task2 = taskManager.addTask(async () => {
  console.log('Выполнение задачи 2');
  await new Promise(resolve => setTimeout(resolve, 1000));
  console.log('Задача 2 завершена');
}, 1, [task1]);

const task3 = taskManager.addTask(async () => {
  console.log('Выполнение задачи 3');
  await new Promise(resolve => setTimeout(resolve, 500));
  console.log('Задача 3 завершена');
}, 3);

const task4 = taskManager.addTask(async () => {
  console.log('Выполнение задачи 4');
  await new Promise(resolve => setTimeout(resolve, 3000));
  console.log('Задача 4 завершена');
}, 1, [task2, task3]);

taskManager.executeTasks()
  .then(() => {
    console.log('Все задачи выполнены');
    console.log('Статусы:', taskManager.getStatus());
  })
  .catch(err => {
    console.error('Ошибка при выполнении задач:', err);
  });

setTimeout(() => {
  taskManager.changePriority(task4, 5);
  console.log('Приоритет задачи 4 изменён на 5');
}, 1000);