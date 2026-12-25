/** 清單還在讀的時候的灰底列 */
export function RowsSkel({
  count,
  poster,
}: {
  count: number;
  poster?: boolean;
}) {
  return (
    <div className='ui-list' role='status' aria-label='載入中'>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className='ui-li ui-sk'>
          {poster && <span className='ui-im ui-p' />}
          <span className='ui-li-t ui-tx'>
            <i />
            <i />
          </span>
        </div>
      ))}
    </div>
  );
}
