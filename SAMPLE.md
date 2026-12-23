# Catalog review · Inglés → español

**5 message IDs · 60 paired inputs · 2 blocking findings · 1 review decision**

The [synthetic Spanish catalog](fixtures/es.json) passed a simple inventory check. Each variable exists somewhere in the corresponding message. Three differences appeared when the same inputs were applied to both languages.

Los cinco mensajes conservaban los nombres de las variables. Al probar las mismas entradas en ambos idiomas, dos mensajes perdían información y otro cambiaba el área del enlace.

## 1 · Inbox — missing sender / Falta el remitente

With `who = Ana` and `n = 1`, the line reads “Ana envió una nota”. Increase the count to two and the plural drops the name.

| Original | Corrección |
| --- | --- |
| Se enviaron 2 notas | Ana envió 2 notas |

Restore `{who}` in the Spanish plural branch. Keep the explicit empty state and singular intact. [Data rule](rules/values.md)

## 2 · Order — click target / Área del enlace

With `id = 841`, the original Spanish message leaves the actual number outside the link. Confirm with the product owner whether the number should open the order. The sample repair follows the English interaction.

| Original | Corrección propuesta |
| --- | --- |
| `<link>Revisar pedido</link> 841` | `Revisar <link>pedido 841</link>` |

El número sigue visible en ambos casos. Solo en la propuesta se puede pulsar para abrir el pedido. [Markup rule](rules/markup.md)

## 3 · Seat count — escaped counter / Cantidad oculta

At `n = 0`, apostrophes make the pound sign literal. Remove the two apostrophes around `#` in the plural branch.

| Original | Corrección |
| --- | --- |
| # asientos | 0 asientos |

## Rerun / Segunda comprobación

| Key | Paired inputs | Before | After |
| --- | ---: | --- | --- |
| inbox | 19 | Block | Clear on sample |
| order | 1 | Review | Clear on sample |
| count | 19 | Block | Clear on sample |
| items | 19 | Clear on sample | Unchanged |
| dispatch | 2 | Clear on sample | Unchanged |

Run from the repository root after [installation](README.md#try-it).

```sh
node cli.mjs en es fixtures/en.json fixtures/es.json
node cli.mjs en es fixtures/en.json fixtures/es.fixed.json
```

The first command returns exit code 1. The second returns 0. The [suggested catalog](fixtures/es.fixed.json) passes the same probes. Literal meaning, style and untested inputs still need editorial review.

La segunda prueba no encontró diferencias estructurales en las 60 entradas. El sentido, el estilo y los casos no incluidos en la muestra requieren revisión editorial.
