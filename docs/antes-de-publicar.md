# Antes de publicar na App Store

O que falta decidir ou fazer. No código, os pontos ligados a esta lista estão marcados com `TODO(publicar)`.

## Em aberto

- [ ] **Política de privacidade:** preencher o responsável e o contato em [privacidade.md](privacidade.md), dizer qual serviço recebe os relatórios de erro e revisar o texto.
- [ ] **Relatórios de erro:** escolher o serviço e pôr o DSN em `app/.env.local` (`EXPO_PUBLIC_ERROS_DSN`). Sem ele, nada sai do celular.
- [ ] **Assinatura:** o app só funciona para quem assina, com a demonstração aberta a todos. Depende da conta de desenvolvedor da Apple. Precisa de:
  - produto de assinatura no App Store Connect, com preço e período;
  - tela de compra com preço, período, "Restaurar compras" e links para a política e os termos;
  - conferir a assinatura ao abrir o app, com uma folga para quem está sem internet;
  - build próprio: compra dentro do app não funciona no Expo Go.
- [ ] **Trial de 7 dias:** é a oferta introdutória da própria assinatura, configurada no App Store Connect. A tela de compra tem de dizer o que acontece quando ele acaba e quanto custa.
- [ ] **Login:** decidir se o app precisa. A Apple não aceita login obrigatório sem um recurso que dependa de conta, e quem cria conta tem de poder apagá-la no app.
- [ ] **Ligar o PC direto pelo app:** pedir à Apple a autorização `com.apple.developer.networking.multicast`.
- [ ] **Licença e repositório:** decidir a licença das próximas versões.

## Para a revisão da Apple

- [ ] Explicar nas notas que o app controla um PC com Windows e que a demonstração mostra tudo sem ele.
- [ ] Vídeo do app com os aparelhos de verdade.
- [ ] Endereço de suporte e política de privacidade no App Store Connect.
