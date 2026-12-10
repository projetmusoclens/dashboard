import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, UserPlus } from 'lucide-react';
import api from '../services/api';
import { User, UserRole } from '../types';
import { useAuth } from './AuthGate';
import { dateFormat, t } from '../i18n';

const cardStyle: React.CSSProperties = { background: 'var(--card-bg)', border: '1px solid var(--border)', borderRadius: 12, padding: '1.25rem', marginBottom: '1rem' };
const titleStyle: React.CSSProperties = { fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '1rem' };
const inputStyle: React.CSSProperties = { padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 8, background: 'var(--input-bg)', color: 'var(--text-primary)', fontSize: 13 };
const buttonStyle: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 11px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--card-bg)', color: 'var(--text-primary)', fontSize: 12, fontWeight: 600, cursor: 'pointer' };
const primaryStyle: React.CSSProperties = { ...buttonStyle, background: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' };

const formatDate = (raw: string | null) => (raw ? dateFormat({ dateStyle: 'short', timeStyle: 'short' }).format(new Date(raw)) : '—');

// Mot de passe proposé à la création ou à la réinitialisation, à transmettre par un canal privé.
function suggestPassword() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const values = new Uint32Array(12);
  crypto.getRandomValues(values);
  return Array.from(values, (value) => alphabet[value % alphabet.length]).join('');
}

const UsersTab: React.FC = () => {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [form, setForm] = useState({ username: '', name: '', password: suggestPassword(), role: 'annotateur' as UserRole });
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    setLoading(true);
    api.listUsers()
      .then((result) => setUsers(result.users))
      .catch((error) => setMessage({ text: error.message, error: true }))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const run = async (action: () => Promise<unknown>, success: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      setMessage({ text: success, error: false });
      refresh();
    } catch (error: any) {
      setMessage({ text: error.message || String(error), error: true });
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const created = { ...form, username: form.username.trim().toLowerCase() };
    run(() => api.createUser(created), t('Compte « {username} » créé. Mot de passe à transmettre : {password}', { username: created.username, password: created.password }))
      .then(() => setForm({ username: '', name: '', password: suggestPassword(), role: 'annotateur' }));
  };

  const resetPassword = (target: User) => {
    const proposal = suggestPassword();
    const password = window.prompt(t('Nouveau mot de passe pour {username} (8 caractères minimum) :', { username: target.username }), proposal);
    if (!password) return;
    run(() => api.updateUser(target.id, { password }), t('Mot de passe de « {username} » réinitialisé : {password}. Ses sessions ouvertes sont fermées.', { username: target.username, password }));
  };

  return (
    <div>
      {message && (
        <div role="status" style={{ ...cardStyle, padding: '0.8rem 1rem', color: message.error ? '#e34948' : 'var(--text-primary)', borderColor: message.error ? '#e34948' : 'var(--accent)' }}>
          {message.text}
        </div>
      )}

      <form onSubmit={submit} style={cardStyle}>
        <h3 style={titleStyle}>{t('Créer un compte')}</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, alignItems: 'end' }}>
          <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>{t('Identifiant')}
            <input required value={form.username} onChange={(event) => setForm({ ...form, username: event.target.value })} placeholder={t('ex. marie.dupont')} autoCapitalize="none" style={inputStyle} />
          </label>
          <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>{t('Nom affiché')}
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder={t('ex. Marie Dupont')} style={inputStyle} />
          </label>
          <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>{t('Mot de passe initial')}
            <input required minLength={8} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} style={inputStyle} />
          </label>
          <label style={{ display: 'grid', gap: 5, fontSize: 12, fontWeight: 700 }}>{t('Rôle')}
            <select value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value as UserRole })} style={inputStyle}>
              <option value="annotateur">{t('Annotateur')}</option>
              <option value="admin">{t('Administrateur')}</option>
            </select>
          </label>
          <button type="submit" disabled={busy} style={{ ...primaryStyle, justifyContent: 'center', padding: '9px 12px' }}><UserPlus size={14} />{' '}{t('Créer')}</button>
        </div>
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
          {t('Transmettez le mot de passe par un canal privé ; la personne pourra le changer depuis « Mon mot de passe ». Identifiant : 3 à 32 caractères parmi a-z, 0-9, « . », « _ », « - ».')}
        </p>
      </form>

      <div style={cardStyle}>
        <h3 style={titleStyle}>{t('Comptes (')}{users.length})</h3>
        {loading ? <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>{t('Chargement…')}</div> : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ color: 'var(--text-muted)', textAlign: 'left' }}>
                  <th style={{ padding: '0.6rem 0.5rem' }}>{t('Identifiant')}</th>
                  <th style={{ padding: '0.6rem 0.5rem' }}>{t('Nom')}</th>
                  <th style={{ padding: '0.6rem 0.5rem' }}>{t('Rôle')}</th>
                  <th style={{ padding: '0.6rem 0.5rem', textAlign: 'right' }}>{t('Annotations')}</th>
                  <th style={{ padding: '0.6rem 0.5rem' }}>{t('Dernière connexion')}</th>
                  <th style={{ padding: '0.6rem 0.5rem' }}>{t('Statut')}</th>
                  <th style={{ padding: '0.6rem 0.5rem' }}>{t('Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} style={{ borderTop: '1px solid var(--border)', opacity: user.active ? 1 : 0.55 }}>
                    <td style={{ padding: '0.6rem 0.5rem', fontWeight: 700 }}>{user.username}{user.id === me.id && <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{' '}{t('(vous)')}</span>}</td>
                    <td style={{ padding: '0.6rem 0.5rem' }}>{user.name}</td>
                    <td style={{ padding: '0.6rem 0.5rem' }}>
                      <select aria-label={t('Rôle de {username}', { username: user.username })} value={user.role} disabled={busy || user.id === me.id} onChange={(event) => run(() => api.updateUser(user.id, { role: event.target.value as UserRole }), t('Rôle de « {username} » modifié.', { username: user.username }))} style={{ ...inputStyle, padding: '5px 8px' }}>
                        <option value="annotateur">{t('Annotateur')}</option>
                        <option value="admin">{t('Administrateur')}</option>
                      </select>
                    </td>
                    <td style={{ padding: '0.6rem 0.5rem', textAlign: 'right' }}>{user.annotations ?? 0}</td>
                    <td style={{ padding: '0.6rem 0.5rem', color: 'var(--text-secondary)' }}>{formatDate(user.last_login_at)}</td>
                    <td style={{ padding: '0.6rem 0.5rem' }}>{user.active ? 'Actif' : t('Désactivé')}</td>
                    <td style={{ padding: '0.6rem 0.5rem' }}>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" disabled={busy} style={buttonStyle} onClick={() => resetPassword(user)}><KeyRound size={13} />{' '}{t('Mot de passe')}</button>
                        {user.id !== me.id && (
                          <button type="button" disabled={busy} style={{ ...buttonStyle, color: user.active ? '#e34948' : 'var(--text-primary)' }} onClick={() => run(() => api.updateUser(user.id, { active: !user.active }), user.active ? t('« {username} » désactivé : il ne peut plus se connecter.', { username: user.username }) : t('« {username} » réactivé.', { username: user.username }))}>
                            {user.active ? t('Désactiver') : t('Réactiver')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
          {t('Désactiver un compte ferme ses sessions et conserve ses annotations. Il doit toujours rester au moins un administrateur actif.')}
        </p>
      </div>
    </div>
  );
};

export default UsersTab;
