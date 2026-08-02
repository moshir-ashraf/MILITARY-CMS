function jsonToObject(target, source = {}, defaults = null) {
  const merged = { ...(defaults || {}), ...(source || {}) };
  Object.keys(merged).forEach((key) => {
    target[key] = merged[key];
  });
  return target;
}

module.exports = jsonToObject;
