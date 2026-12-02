"use strict";

function readZetaProfile(html) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const page = template.content;
  const component = name => `[data-sentry-component="${name}"]`;
  const tidy = value => (value || "").replace(/\s+/g, " ").trim();
  const headings = [...page.querySelectorAll("h3")];
  const heading = (...names) => headings.find(node => names.includes(tidy(node.textContent)));
  const castCards = [...(heading("캐릭터")?.parentElement.querySelectorAll(
    [component("PlotCharacter"), component("PlotCharacterAbout")].join(",")
  ) || [])];

  function plainText(element) {
    if (!element) return "";
    const copy = element.cloneNode(true);
    copy.querySelectorAll("br").forEach(node => node.replaceWith(" "));
    copy.querySelectorAll("p, div").forEach(node => node.append(" "));
    return tidy(copy.textContent);
  }

  function imageURL(image) {
    const src = image?.getAttribute("src");
    if (!src) return "";
    const url = URL.parse(src, "https://zeta-ai.io");
    return url?.origin === "https://image.zeta-ai.io" ? url.href : "";
  }

  function avatarFor(message, speaker) {
    const avatar = imageURL(message.querySelector('img[alt="캐릭터 프로필 이미지"]'));
    if (avatar) return avatar;
    const byName = castCards.map(card => [...card.querySelectorAll("img")]
      .find(image => image.alt === "Profile image of " + speaker)).filter(Boolean);
    return byName.length === 1 ? imageURL(byName[0]) : "";
  }

  function readTurn(node) {
    if (node.matches(component("NarratorBubble"))) return {scene: plainText(node)};
    const bubble = node.querySelector(component("ChatBubbleContainer"));
    if (!bubble) return null;
    const name = [...node.querySelectorAll("span")].find(span => !bubble.contains(span));
    const speaker = tidy(name?.textContent);
    const speech = bubble.cloneNode(true);
    speech.querySelectorAll("em").forEach(direction => direction.remove());
    const line = plainText(speech);
    if (!line || !speaker) return {scene: plainText(bubble)};
    return {speaker, line, avatar: avatarFor(node, speaker)};
  }

  const intro = heading("에피소드", "인트로")?.parentElement;
  const messages = intro?.querySelector(component("PlotIntroMessages"));
  const turns = [...(messages?.querySelectorAll(
    [component("NarratorBubble"), component("StaticIntroMessage")].join(",")
  ) || [])];

  const descriptionBlock = heading("소개")?.nextElementSibling;
  const hasText = text => /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text);
  const description = descriptionBlock && !descriptionBlock.matches("h3") && !descriptionBlock.querySelector("h3")
    ? plainText(descriptionBlock) : "";
  const role = /^(?:\[\s*(?:메인\s*|서브\s*)?(?:히로인|공략\s*대상|여주인공)\s*\]|(?:역할|포지션)\s*[:：]\s*(?:메인\s*|서브\s*)?(?:히로인|공략\s*대상|여주인공))$/u;
  const cast = castCards.map(card => {
    const name = card.querySelector(".heading2");
    const block = name?.nextElementSibling;
    const text = plainText(block);
    const traits = text.match(/\[특징\]\s*(?:->\s*)?(.+)/u);
    const bio = traits ? traits[1].split(/\s*->\s*/u)[0] : text;
    const marked = block && [block, ...block.querySelectorAll("p, li")].some(part =>
      part.textContent.split(/[\r\n]+/).some(line => role.test(line.trim())));
    return {name: tidy(name?.textContent), bio, marked, card};
  }).filter(person => person.name);
  const biographies = cast.filter(person => hasText(person.bio));
  const marked = biographies.filter(person => person.marked);
  let person = marked[0] || biographies[0];
  if (marked.length > 1) {
    for (const node of turns) {
      const turn = readTurn(node);
      const match = marked.find(candidate => candidate.name === turn?.speaker);
      if (match) {
        person = match;
        break;
      }
    }
  }
  const sceneText = hasText(description) ? description : "";
  if (sceneText || person) {
    const data = {kind: "description", scene: sceneText};
    if (person) {
      data.speaker = person.name;
      data.bio = person.bio;
      data.avatar = imageURL(person.card.querySelector("img"));
    }
    return data;
  }

  let dialogue, scene;
  for (const node of turns) {
    const turn = readTurn(node);
    if (turn?.line) {
      if (turn.speaker === cast[0]?.name) {
        dialogue = turn;
        break;
      }
      dialogue ??= turn;
    } else if (turn?.scene) {
      scene ??= turn.scene;
    }
  }
  if (!dialogue && !scene) return null;
  const title = tidy(intro.querySelector(":scope > button")?.textContent);
  return {kind: "opening", title, ...(dialogue || {scene})};
}
