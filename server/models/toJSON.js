// Shared toJSON transform for every model:
// expose _id as "id" (string) and hide _id, __v and passwordHash.
export function toJSONTransform(doc, ret) {
  ret.id = ret._id.toString();
  delete ret._id;
  delete ret.__v;
  delete ret.passwordHash; // never send the hash, even if it was loaded
  return ret;
}