const levels=Object.freeze({PUBLIC:"PUBLIC",MEMBER:"MEMBER",DEVELOPER:"DEVELOPER",DISABLED:"DISABLED"});
export const features=Object.freeze({levels,access:Object.freeze({mcpAgent:levels.PUBLIC,aiKey:levels.DEVELOPER,repositoryBackup:levels.MEMBER}),events:Object.freeze({check:"feature_access_check",denied:"feature_access_denied",popup:"feature_access_popup",dismiss:"feature_access_dismiss"})});
