export function goodPassword(password, user) {
  if (
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 256
  )
    return false;
  const p = password.toLowerCase();
  return !(
    /^\d+$/.test(p) ||
    /^(.)\1+$/.test(p) ||
    /^(password|qwerty|eagle|welcome|admin|abcd)[\W_]*\d{0,6}$/.test(p) ||
    (user && p.includes(String(user).toLowerCase()))
  );
}
