export function profileAccountDescriptionKey(input: {
  hasLocalPassword: boolean;
  isSsoUser: boolean;
}): "ssoDescription" | "linkedDescription" | "localDescription" {
  if (input.isSsoUser && input.hasLocalPassword) {
    return "linkedDescription";
  }
  return input.isSsoUser ? "ssoDescription" : "localDescription";
}
