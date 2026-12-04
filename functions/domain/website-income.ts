export const websiteIncomeRowsCte = `
WITH uniquely_linked_accounts AS (
    SELECT adsense_account_id
    FROM websites
    WHERE adsense_account_id IS NOT NULL
    GROUP BY adsense_account_id
    HAVING COUNT(*) = 1
), website_income_rows AS (
    SELECT id, website_id, income_month, source, currency, amount, 'website' AS origin
    FROM website_income
    UNION ALL
    SELECT NULL, w.id, i.income_month, 'AdSense', 'USD',
           i.amount_usd,
           'adsense_account'
    FROM adsense_income i
    JOIN uniquely_linked_accounts u ON u.adsense_account_id = i.adsense_account_id
    JOIN websites w ON w.adsense_account_id = i.adsense_account_id
    WHERE NOT EXISTS (
        SELECT 1 FROM website_income wi
        WHERE wi.website_id = w.id AND wi.income_month = i.income_month AND lower(trim(wi.source)) = 'adsense' AND upper(trim(wi.currency)) = 'USD'
    )
    UNION ALL
    SELECT NULL, w.id, i.income_month, 'AdSense', 'CNY', i.amount_cny, 'adsense_account'
    FROM adsense_income i
    JOIN uniquely_linked_accounts u ON u.adsense_account_id = i.adsense_account_id
    JOIN websites w ON w.adsense_account_id = i.adsense_account_id
    WHERE i.amount_cny IS NOT NULL
      AND NOT EXISTS (
          SELECT 1 FROM website_income wi
          WHERE wi.website_id = w.id AND wi.income_month = i.income_month AND lower(trim(wi.source)) = 'adsense' AND upper(trim(wi.currency)) = 'CNY'
      )
)
`

// Account uniqueness is always evaluated across the entire portfolio, even for one page.
export const scopedWebsiteIncomeRowsCte = (ids:readonly number[]) => {
 const list=JSON.stringify(ids)
 const relation=`SELECT value FROM json_each('${list}')`
 return websiteIncomeRowsCte.replace('FROM website_income\n',`FROM website_income WHERE website_id IN (${relation})\n`)
  .replace('WHERE NOT EXISTS (',`WHERE w.id IN (${relation}) AND NOT EXISTS (`)
  .replace('WHERE i.amount_cny IS NOT NULL',`WHERE w.id IN (${relation}) AND i.amount_cny IS NOT NULL`)
}
