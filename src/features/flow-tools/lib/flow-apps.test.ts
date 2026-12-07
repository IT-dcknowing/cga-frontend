import { describe, expect, it, vi } from 'vitest';
import {
  FLOW_APPS,
  flowIdOf,
  isWebLink,
  openLinkInNewTab,
  type FlowIds,
} from '@/features/flow-tools/lib/flow-apps';

/*
 * Applications Flow de « Suivi des adhérents » (décision 0025) : identifiant du dossier dans chaque
 * application, lien web seulement, ouverture dans un nouvel onglet.
 */

const LINK = 'https://rhflow.flow.test/cga_connect/1?expires=1796675552&signature=demo';

function ids(overrides: Partial<FlowIds> = {}): FlowIds {
  return { rhflow_id: null, sellflow_id: null, comptaflow_id: null, ...overrides };
}

/** Onglet ouvert au clic, simulé. */
function fakeTab() {
  return {
    opener: {} as unknown,
    location: { replace: vi.fn() },
    close: vi.fn(),
  };
}

/** Fenêtre qui ouvre `tab` (ou rien : fenêtre surgissante bloquée). */
function fakeWindow(tab: ReturnType<typeof fakeTab> | null) {
  return { open: vi.fn(() => tab as unknown as Window | null) };
}

describe('applications Flow', () => {
  it('les clés sont celles du paramètre `{app}` du serveur ; Legal Flow n’en a pas', () => {
    expect(FLOW_APPS).toEqual(['sellflow', 'comptaflow', 'rhflow']);
  });

  it('identifiant du dossier dans chaque application, sans espaces ; absent ou vide : aucun', () => {
    const member = ids({ rhflow_id: '1', sellflow_id: ' SELL-1 ', comptaflow_id: null });

    expect(flowIdOf(member, 'rhflow')).toBe('1');
    expect(flowIdOf(member, 'sellflow')).toBe('SELL-1');
    expect(flowIdOf(member, 'comptaflow')).toBeNull();
    expect(flowIdOf(ids({ rhflow_id: '' }), 'rhflow')).toBeNull();
    expect(flowIdOf(ids({ rhflow_id: '   ' }), 'rhflow')).toBeNull();
  });

  it('OWASP A03 · seul un lien web absolu est suivi', () => {
    expect(isWebLink(LINK)).toBe(true);
    expect(isWebLink('http://127.0.0.1:8000/cga_connect/1?signature=abc')).toBe(true);

    for (const link of [
      '',
      'javascript:alert(1)',
      'data:text/html,<p>x</p>',
      'ftp://rhflow.flow.test/',
      '//evil.test/',
      '/cga_connect/1',
      'https://',
      'https://rhflow.flow.test/ espace',
    ]) {
      expect(isWebLink(link), link).toBe(false);
    }
  });
});

describe('openLinkInNewTab', () => {
  it('ouvre l’onglet dès le clic, coupe son lien avec CGA Connect, puis le dirige vers le lien', async () => {
    const tab = fakeTab();
    const win = fakeWindow(tab);
    const load = vi.fn(() => Promise.resolve(LINK));

    await openLinkInNewTab(load, win);

    expect(win.open).toHaveBeenCalledTimes(1);
    expect(win.open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
    expect(load).toHaveBeenCalledTimes(1);
    expect(tab.location.replace).toHaveBeenCalledWith(LINK);
    expect(tab.close).not.toHaveBeenCalled();
  });

  it('referme l’onglet et relaie l’erreur quand le lien n’arrive pas', async () => {
    const tab = fakeTab();
    const failure = new Error('502');

    await expect(openLinkInNewTab(() => Promise.reject(failure), fakeWindow(tab))).rejects.toBe(
      failure,
    );

    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(tab.location.replace).not.toHaveBeenCalled();
  });

  it('OWASP A03 · un lien qui n’est pas web n’est jamais suivi : l’onglet est refermé', async () => {
    const tab = fakeTab();

    await expect(
      openLinkInNewTab(() => Promise.resolve('javascript:alert(1)'), fakeWindow(tab)),
    ).rejects.toThrow();

    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(tab.location.replace).not.toHaveBeenCalled();
  });

  it('onglet bloqué au clic : le lien est ouvert ensuite, sans lien avec CGA Connect', async () => {
    const win = fakeWindow(null);

    await openLinkInNewTab(() => Promise.resolve(LINK), win);

    expect(win.open).toHaveBeenNthCalledWith(1, '', '_blank');
    expect(win.open).toHaveBeenNthCalledWith(2, LINK, '_blank', 'noopener,noreferrer');
  });

  it('onglet bloqué et lien absent : rien n’est ouvert, l’erreur est relayée', async () => {
    const win = fakeWindow(null);

    await expect(openLinkInNewTab(() => Promise.reject(new Error('502')), win)).rejects.toThrow(
      '502',
    );

    expect(win.open).toHaveBeenCalledTimes(1);
  });

  it('par défaut, ouvre l’onglet de la fenêtre du navigateur', async () => {
    const tab = fakeTab();
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as unknown as Window);

    await openLinkInNewTab(() => Promise.resolve(LINK));

    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.location.replace).toHaveBeenCalledWith(LINK);
    open.mockRestore();
  });
});
