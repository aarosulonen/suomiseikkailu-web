export function lingoNumber(value) {
  const match = String(value ?? '').match(/^\s*([+-]?)\s*(\d+)/);
  return match ? Number(`${match[1]}${match[2]}`) : null;
}

export function replyMoneyResult(effect, money) {
  const parts = effect.split(',').map(part => part.trim());
  let balance = money;
  for (let index = 0; index + 1 < parts.length; index += 2) {
    if (parts[index].toLowerCase() !== 'money') continue;
    const change = lingoNumber(parts[index + 1]) || 0;
    if (change < 0 && balance + change < 0) return null;
    balance += change;
  }
  return balance;
}
