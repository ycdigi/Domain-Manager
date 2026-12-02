import { encryptCredential } from '../utils/credentials'

export const defaultTokenWrite = async (db: D1Database, accountId: number, token: string, key?: string) => {
    const ciphertext = await encryptCredential(token, key)
    return db.prepare(`INSERT INTO provider_credentials(account_id,label,ciphertext,token_last4,is_default,status)
        VALUES (?,'默认 Token',?,?,1,'有效')
        ON CONFLICT(account_id) WHERE is_default=1 DO UPDATE SET ciphertext=excluded.ciphertext,token_last4=excluded.token_last4,status='有效',expires_at=NULL,updated_at=CURRENT_TIMESTAMP`)
        .bind(accountId, ciphertext, token.slice(-4))
}
