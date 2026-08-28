/**
 * Domain object -> API representation.
 *
 * An explicit whitelist, not `res.json(task)`. When someone later adds an
 * internal field to the stored shape (an owner id, a soft-delete flag), it does
 * not leak to every client the same afternoon.
 */

/**
 * @param {{id:number,title:string,done:boolean,createdAt:string,updatedAt:string}} task
 */
export function serializeTask(task) {
  return {
    id: task.id,
    title: task.title,
    done: task.done,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

export function serializeTasks(tasks) {
  return tasks.map(serializeTask);
}

export default serializeTask;
