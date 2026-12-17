import {CORE} from "../linkcore.js";
const feedback=CORE.feedback,uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validFeedback(b){return !!b&&typeof b.id==="string"&&uuid.test(b.id)&&Number.isInteger(b.rating)&&b.rating>=feedback.ratingMin&&b.rating<=feedback.ratingMax&&typeof b.subject==="string"&&b.subject.trim().length>0&&b.subject.trim().length<=feedback.subjectMax&&typeof b.content==="string"&&b.content.trim().length>0&&b.content.trim().length<=feedback.contentMax}
