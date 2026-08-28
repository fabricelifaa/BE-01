/**
 * Pagination helpers.
 *
 * A list endpoint that returns "everything" is a denial-of-service waiting for
 * the dataset to grow, so every list response here is paginated and says so in
 * its `meta` block.
 */
export const PAGINATION_DEFAULTS = Object.freeze({
  limit: 20,
  maxLimit: 100,
  offset: 0,
});

/**
 * @param {Array} items    the full, already-filtered collection
 * @param {number} limit
 * @param {number} offset
 * @returns {{data: Array, meta: object}}
 */
export function paginate(items, limit, offset) {
  const total = items.length;
  const page = items.slice(offset, offset + limit);

  return {
    data: page,
    meta: {
      total,
      count: page.length,
      limit,
      offset,
      hasMore: offset + page.length < total,
    },
  };
}

export default paginate;
