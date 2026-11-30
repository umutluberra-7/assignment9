// Shared toJSON transform for every model:
// expose _id as "id" (string) and hide _id and __v.
export function toJSONTransform(doc, ret) {
  ret.id = ret._id.toString();
  delete ret._id;
  delete ret.__v;
  return ret;
}