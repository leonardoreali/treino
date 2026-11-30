# Coach de IA gratuito

Este Worker é o intermediário entre o app estático no GitHub Pages e o Gemini. A chave Gemini só existe como segredo da Cloudflare; ela não vai para o JavaScript do app, o navegador ou o Git.

## Configuração única

1. Crie uma chave no [Google AI Studio](https://aistudio.google.com/app/apikey), mantendo o projeto no nível gratuito e sem habilitar faturamento pago. O Gemini pode usar pedidos do nível gratuito para melhorar produtos do Google; não envie dados pessoais, de saúde ou informações confidenciais.
2. Crie uma conta Cloudflare gratuita. Instale Node.js e Wrangler (`npm install -g wrangler`) e autentique (`wrangler login`).
3. Nesta pasta, cadastre a chave de forma sigilosa: `wrangler secret put GEMINI_API_KEY`. Cole a chave no prompt seguro do terminal; ela não é gravada neste repositório.
4. Publique com `wrangler deploy`.
5. Em Perfil → Ajustes no app, cole o endereço `https://nina-ai-coach.<seu-subdominio>.workers.dev` e salve.

O Worker permite chamadas apenas da origem GitHub Pages deste app, limita cada combinação de IP e instalação a 10 pedidos por minuto e limita perguntas e respostas. O rate limit da Cloudflare é aproximado e por localização; a quota gratuita do Gemini é definida pela Google e pode variar por modelo, projeto e disponibilidade. O endpoint não usa ferramentas, pesquisa web, banco de dados ou chamadas pagas.

## Remover/desligar

Apague o campo do endereço em Perfil → Ajustes para desligar no aparelho. Para revogar a chave, remova o Worker na Cloudflare e/ou revogue a chave no Google AI Studio.
