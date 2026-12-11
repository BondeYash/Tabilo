export type MenuItem = { available?: boolean; sourceRow: number; category: string; english: string; gujarati: string; serving: string; pricePaise: number | null }
export const priceLabel = (price: number | null) => price === null ? 'Ask staff' : '₹' + (price / 100).toLocaleString('en-IN')
export function matches(item: MenuItem, query: string) {
  const text = [item.english, item.gujarati, item.category].join(' ').normalize().toLocaleLowerCase()
  return text.includes(query.trim().normalize().toLocaleLowerCase())
}

export type OrderLine = { sourceRow:number; quantity:number; expectedPaise:number }

export const transitions: Record<string,readonly string[]> = {
 PENDING:['ACCEPTED','REJECTED','CANCELLED'], ACCEPTED:['PREPARING','CANCELLED'],
 PREPARING:['READY','CANCELLED'], READY:['COMPLETED']
}
