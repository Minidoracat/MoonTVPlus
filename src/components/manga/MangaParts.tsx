/** 用全形空白隔開的一行小字。放不下時整段換到下一行，不會剩一個「話」字 */
export default function MangaParts({ text }: { text: string }) {
  return (
    <>
      {text.split('　').map((part, index) => [
        index > 0 && '　',
        <span key={part} className='ui-mg-nb'>
          {part}
        </span>,
      ])}
    </>
  );
}
