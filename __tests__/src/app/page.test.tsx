import {fireEvent, render, screen, within} from '@testing-library/react';
import Home from '../../../src/app/page';
import {formatAmps, MAX_APPLIANCE_AMPS_TENTHS, MAX_APPLIANCES} from '../../../src/lib/ampere/validation';

const catalog = `name,runningAmps,startupAmps,initiallyEnabled,note
冷蔵庫,2.5,,false,200L級の目安
エアコン,6.0,,false,100V・6畳用の目安
電子レンジ,14.0,,false,低価格帯オーブンレンジの目安`;

const createResponse = (body: string, status = 200): Response => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
} as Response);

describe('Home', () => {
    afterEach(() => jest.restoreAllMocks());

    it('loads the initial catalog, applies appliance toggles and the upper limit', async () => {
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(catalog));
        render(<Home/>, {reactStrictMode: false});

        expect(await screen.findByRole('heading', {name: '登録家電一覧'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '適用'})).not.toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '0.0A'})).toBeInTheDocument();
        expect(screen.queryByText('合計 0.0A', {exact: true})).not.toBeInTheDocument();
        expect(screen.queryByText('家電ごとの内訳')).not.toBeInTheDocument();
        expect(screen.getByRole('region', {name: '使用状況'})).toBeInTheDocument();
        expect(screen.getByText('商用電源側の合計')).toBeInTheDocument();
        expect(screen.queryByText(/100V換算であり、実際の出力・使用時間は機器や条件で異なります/)).not.toBeInTheDocument();
        expect(screen.queryByText('上限 20.0A', {exact: true})).not.toBeInTheDocument();
        expect(screen.getByText('（0.0%）')).toBeInTheDocument();
        expect(screen.queryByText('比較する基準')).not.toBeInTheDocument();
        expect(screen.queryByText('この画面をリロードすると、上限は20.0Aに、家電はCSVの初期状態に戻ります。')).not.toBeInTheDocument();
        const totalHeading = screen.getByRole('heading', {name: '0.0A'});
        const safetyNote = screen.getByText('※100V家電用の目安数値です（遮断保証なし）');
        expect(totalHeading.compareDocumentPosition(safetyNote) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を集計に含める'}));
        expect(screen.getByRole('heading', {name: '2.5A'})).toBeInTheDocument();
        expect(screen.getByText('（8.3%）')).toBeInTheDocument();
        expect(screen.getByText('(8.3%)')).toBeInTheDocument();

        const limitSelect = screen.getByRole('combobox', {name: '商用電源の契約アンペア数'});
        fireEvent.change(limitSelect, {target: {value: '100'}});
        expect(screen.getByText('✓ 契約上限内')).toBeInTheDocument();
        expect(screen.getByText('残り 7.5A')).toBeInTheDocument();
        expect(screen.getByText('（25.0%）')).toBeInTheDocument();
        expect(screen.getByText('(25.0%)')).toBeInTheDocument();
        expect(screen.getByRole('img', {name: /商用電源の契約上限内/})).toBeInTheDocument();
    });

    it('moves an appliance load to the portable power station and checks startup output', async () => {
        const portableCatalog = catalog.replace('冷蔵庫,2.5,,false', '冷蔵庫,2.5,16.0,false');
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(portableCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        const applianceRow = screen.getByRole('heading', {name: '冷蔵庫'}).closest('li');
        expect(applianceRow).not.toBeNull();
        expect(within(applianceRow as HTMLElement).getAllByRole('switch').map((toggle) => toggle.getAttribute('aria-label')))
            .toEqual(['冷蔵庫を集計に含める', '冷蔵庫を起動中にする', '冷蔵庫の使用電源']);
        expect(within(applianceRow as HTMLElement).getByText('電源: 商用')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を集計に含める'}));
        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を起動中にする'}));
        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫の使用電源'}));

        expect(screen.getByRole('switch', {name: '冷蔵庫の使用電源'})).toHaveAttribute('aria-checked', 'true');
        expect(within(applianceRow as HTMLElement).getByText('電源: ポータブル')).toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '0.0A'})).toBeInTheDocument();
        const portableSection = screen.getByRole('region', {name: 'ポータブル電源の使用状況'});
        const householdChart = screen.getByRole('region', {name: '使用状況'});
        expect(householdChart.compareDocumentPosition(portableSection) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(within(portableSection).getByText('1,600W / 1,550W')).toBeInTheDocument();
        expect(within(portableSection).getByText(/運転時の使用時間目安: 約3.5時間/)).toBeInTheDocument();
        expect(within(portableSection).getByText(/定格出力を超えています/)).toBeInTheDocument();
        expect(within(portableSection).getByText(/1ポート最大1,500W/)).toBeInTheDocument();
        expect(within(portableSection).getByRole('img'))
            .toHaveAccessibleName(/ポータブル電源で使用中の家電ごとの推定出力グラフ。合計1,600W、AC定格出力上限1,550W/);
        expect(within(portableSection).getByRole('list', {name: 'ポータブル電源グラフの凡例'}))
            .toHaveTextContent('冷蔵庫');

        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を起動中にする'}));
        expect(within(portableSection).getByText('250W / 1,550W')).toBeInTheDocument();
        expect(within(portableSection).getByRole('img')).toHaveAccessibleName(/合計250W/);
        expect(within(portableSection).queryByText(/定格出力を超えています/)).not.toBeInTheDocument();
    });

    it('offers upper limits from 10A to 60A in 10A increments', async () => {
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(catalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        const limitSelect = screen.getByRole('combobox', {name: '商用電源の契約アンペア数'});
        expect(limitSelect).toHaveValue('300');
        expect(within(limitSelect).getAllByRole('option').map((option) => option.textContent)).toEqual([
            '10A',
            '20A',
            '30A',
            '40A',
            '50A',
            '60A',
        ]);
    });

    it('includes the refrigerator, air conditioner and PC appliances in usage by default', async () => {
        const initiallyEnabledCatalog = [
            catalog
                .replace('冷蔵庫,2.5,,false', '冷蔵庫,2.5,,true')
                .replace('エアコン,6.0,,false', 'エアコン,6.0,,true'),
            'ノートPC,0.7,,true,65W級の目安',
            'デスクトップPC,1.5,,true,150W級の目安',
        ].join('\n');
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(initiallyEnabledCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        expect(screen.getByRole('switch', {name: '冷蔵庫を集計に含める'})).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('switch', {name: 'エアコンを集計に含める'})).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('switch', {name: 'ノートPCを集計に含める'})).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('switch', {name: 'デスクトップPCを集計に含める'})).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('heading', {name: '10.7A'})).toBeInTheDocument();
        expect(screen.getByRole('switch', {name: '冷蔵庫を起動中にする'})).toHaveAttribute('aria-checked', 'false');
    });

    it('sorts once on initial display and preserves order as appliance states change', async () => {
        const unsortedCatalog = `name,runningAmps,startupAmps,initiallyEnabled,note
冷蔵庫,2.5,4.0,true,目安
エアコン,6.0,,false,目安
電子レンジ,14.0,,false,目安
デスクトップPC,3.0,,true,目安`;
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(unsortedCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        const applianceList = screen.getByRole('heading', {name: '登録家電一覧'})
            .closest('section');
        expect(applianceList).not.toBeNull();
        const rows = within(applianceList as HTMLElement).getByRole('list');
        expect(within(rows).getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
            'デスクトップPC',
            '冷蔵庫',
            '電子レンジ',
            'エアコン',
        ]);

        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を起動中にする'}));
        expect(within(rows).getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
            'デスクトップPC',
            '冷蔵庫',
            '電子レンジ',
            'エアコン',
        ]);
        expect(screen.getByRole('heading', {name: '7.0A'})).toBeInTheDocument();

        fireEvent.click(screen.getByRole('switch', {name: '電子レンジを集計に含める'}));
        expect(within(rows).getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
            'デスクトップPC',
            '冷蔵庫',
            '電子レンジ',
            'エアコン',
        ]);
    });

    it('filters the appliance list to enabled appliances while keeping the registered count', async () => {
        const partlyEnabledCatalog = catalog.replace('冷蔵庫,2.5,,false', '冷蔵庫,2.5,,true');
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(partlyEnabledCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        const filter = screen.getByRole('checkbox', {name: '使用中のみ表示'});
        const hideNotes = screen.getByRole('checkbox', {name: 'メモを非表示'});
        expect(screen.getByText('3 台')).toBeInTheDocument();
        expect(screen.getByText('200L級の目安')).toBeInTheDocument();
        fireEvent.click(hideNotes);
        expect(screen.queryByText('200L級の目安')).not.toBeInTheDocument();
        fireEvent.click(hideNotes);
        expect(screen.getByText('200L級の目安')).toBeInTheDocument();

        fireEvent.click(filter);

        expect(screen.getByRole('heading', {name: '冷蔵庫'})).toBeInTheDocument();
        expect(screen.queryByRole('heading', {name: 'エアコン'})).not.toBeInTheDocument();
        expect(screen.queryByRole('heading', {name: '電子レンジ'})).not.toBeInTheDocument();
        expect(screen.getByText('3 台')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を集計に含める'}));
        expect(screen.getByRole('status')).toHaveTextContent('使用中の家電はありません。');
        expect(screen.getByText('3 台')).toBeInTheDocument();

        fireEvent.click(filter);
        expect(screen.getByRole('heading', {name: 'エアコン'})).toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '電子レンジ'})).toBeInTheDocument();
    });

    it('filters the appliance list to unused appliances and keeps the filters mutually exclusive', async () => {
        const partlyEnabledCatalog = catalog.replace('冷蔵庫,2.5,,false', '冷蔵庫,2.5,,true');
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(partlyEnabledCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        const enabledFilter = screen.getByRole('checkbox', {name: '使用中のみ表示'});
        const unusedFilter = screen.getByRole('checkbox', {name: '未使用のみ表示'});
        fireEvent.click(unusedFilter);

        expect(unusedFilter).toBeChecked();
        expect(enabledFilter).not.toBeChecked();
        expect(screen.queryByRole('heading', {name: '冷蔵庫'})).not.toBeInTheDocument();
        expect(screen.getByRole('heading', {name: 'エアコン'})).toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '電子レンジ'})).toBeInTheDocument();
        expect(screen.getByText('3 台')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('switch', {name: 'エアコンを集計に含める'}));
        expect(screen.queryByRole('heading', {name: 'エアコン'})).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('switch', {name: '電子レンジを集計に含める'}));
        expect(screen.getByText('未使用の家電はありません。')).toBeInTheDocument();

        fireEvent.click(enabledFilter);
        expect(enabledFilter).toBeChecked();
        expect(unusedFilter).not.toBeChecked();
        expect(screen.getByRole('heading', {name: '冷蔵庫'})).toBeInTheDocument();
        expect(screen.getByRole('heading', {name: 'エアコン'})).toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '電子レンジ'})).toBeInTheDocument();
    });

    it('filters the appliance list to portable power assignments and combines with usage filters', async () => {
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(catalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        fireEvent.click(screen.getByRole('switch', {name: '電子レンジの使用電源'}));
        const portableFilter = screen.getByRole('checkbox', {name: 'ポータブル電源のみ表示'});
        fireEvent.click(portableFilter);

        expect(portableFilter).toBeChecked();
        expect(screen.getByRole('heading', {name: '電子レンジ'})).toBeInTheDocument();
        expect(screen.queryByRole('heading', {name: '冷蔵庫'})).not.toBeInTheDocument();
        expect(screen.getByText('3 台')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('checkbox', {name: '使用中のみ表示'}));
        expect(screen.getByRole('status')).toHaveTextContent('使用中のポータブル電源家電はありません。');
        fireEvent.click(screen.getByRole('checkbox', {name: '未使用のみ表示'}));
        expect(screen.getByRole('heading', {name: '電子レンジ'})).toBeInTheDocument();

        fireEvent.click(screen.getByRole('switch', {name: '電子レンジの使用電源'}));
        expect(screen.getByRole('status')).toHaveTextContent('未使用のポータブル電源家電はありません。');
    });

    it('shows configured running and startup amps separately from current usage', async () => {
        const configuredCatalog = `name,runningAmps,startupAmps,initiallyEnabled,note
冷蔵庫,2.5,4.0,false,目安
電子レンジ,15.0,,false,目安`;
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(configuredCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        const fridgeRow = screen.getByRole('heading', {name: '冷蔵庫'}).closest('li');
        expect(fridgeRow).not.toBeNull();
        expect(within(fridgeRow as HTMLElement).getByText('運転中 2.5A・起動時 4.0A')).toBeInTheDocument();
        expect(within(fridgeRow as HTMLElement).getByText('0.0A')).toBeInTheDocument();
        expect(within(fridgeRow as HTMLElement).queryByText(/現在の集計値/)).not.toBeInTheDocument();

        const microwaveRow = screen.getByRole('heading', {name: '電子レンジ'}).closest('li');
        expect(microwaveRow).not.toBeNull();
        expect(within(microwaveRow as HTMLElement).getByText('運転中 15.0A・起動時 未登録（運転中値を使用）')).toBeInTheDocument();
    });

    it('does not show totals on catalog errors and allows retrying', async () => {
        const fetchMock = jest.spyOn(global, 'fetch')
            .mockResolvedValueOnce(createResponse('bad', 500))
            .mockResolvedValueOnce(createResponse(catalog));
        render(<Home/>, {reactStrictMode: false});

        expect(await screen.findByRole('alert')).toHaveTextContent('HTTP 500');
        expect(screen.queryByRole('heading', {name: '0.0A'})).not.toBeInTheDocument();
        expect(screen.queryByRole('img')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: '再試行'}));
        expect(await screen.findByRole('heading', {name: '登録家電一覧'})).toBeInTheDocument();
        expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
        expect(screen.getByRole('combobox', {name: '商用電源の契約アンペア数'})).toHaveValue('300');
    });

    it('adds a user appliance as enabled and distinguishes starting state', async () => {
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(catalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        fireEvent.change(screen.getByLabelText(/家電名/), {target: {value: '扇風機'}});
        fireEvent.change(screen.getByLabelText(/運転中アンペア数/), {target: {value: '1.2'}});
        fireEvent.change(screen.getByLabelText(/起動時アンペア数/), {target: {value: '2.8'}});
        fireEvent.click(screen.getByRole('button', {name: '追加'}));

        expect(screen.getByRole('switch', {name: '扇風機を集計に含める'})).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('heading', {name: '1.2A'})).toBeInTheDocument();
        fireEvent.click(screen.getByRole('switch', {name: '扇風機を起動中にする'}));
        expect(screen.getByRole('switch', {name: '扇風機を起動中にする'})).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('heading', {name: '2.8A'})).toBeInTheDocument();
    });

    it('explains that the appliance value is capped to preserve exact totals', async () => {
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(catalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        fireEvent.change(screen.getByLabelText(/家電名/), {target: {value: '極端な値の家電'}});
        fireEvent.change(screen.getByLabelText(/運転中アンペア数/), {target: {value: '180143985094819.2'}});
        fireEvent.click(screen.getByRole('button', {name: '追加'}));

        expect(screen.getByText(/1台あたり.*以下で入力してください/)).toBeInTheDocument();
        expect(screen.queryByRole('heading', {name: '極端な値の家電'})).not.toBeInTheDocument();
    });

    it('renders maximum totals and long appliance text without unbroken chart-axis labels', async () => {
        const longName = '名前'.repeat(40);
        const longNote = '備考'.repeat(60);
        const maxAmps = formatAmps(MAX_APPLIANCE_AMPS_TENTHS).replace(/A$/, '');
        const maxCatalog = [
            'name,runningAmps,startupAmps,initiallyEnabled,note',
            ...Array.from({length: MAX_APPLIANCES}, (_, index) =>
                `${index === 0 ? longName : `家電${index}`},${maxAmps},,true,${index === 0 ? longNote : '参考値'}`
            ),
        ].join('\n');
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(maxCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        expect(screen.getByRole('heading', {name: formatAmps(MAX_APPLIANCE_AMPS_TENTHS * MAX_APPLIANCES)})).toBeInTheDocument();
        expect(screen.getAllByText(/兆A$/).length).toBeGreaterThan(0);
        const longNameHeading = screen.getByRole('heading', {name: longName});
        const applianceRow = longNameHeading.closest('li');
        expect(applianceRow).not.toBeNull();
        expect(within(applianceRow as HTMLElement).getByText(longNote)).toBeInTheDocument();
    });

    it('rejects adding an appliance when the catalog already contains fifty', async () => {
        const fiftyAppliances = [
            'name,runningAmps,startupAmps,initiallyEnabled,note',
            ...Array.from({length: 50}, (_, index) => `家電${index},1.0,,false,参考値`),
        ].join('\n');
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(fiftyAppliances));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});
        fireEvent.change(screen.getByLabelText(/家電名/), {target: {value: '追加分'}});
        fireEvent.change(screen.getByLabelText(/運転中アンペア数/), {target: {value: '1.0'}});
        fireEvent.click(screen.getByRole('button', {name: '追加'}));

        expect(screen.getByRole('alert')).toHaveTextContent('登録上限の50台に達しています');
        expect(screen.getByText('50 / 50 台')).toBeInTheDocument();
    });

    it('keeps the enabled state of appliances with the same name independent', async () => {
        const duplicateCatalog = `name,runningAmps,startupAmps,initiallyEnabled,note
扇風機,1.0,,false,1台目
扇風機,1.0,,false,2台目`;
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(duplicateCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});

        const switches = screen.getAllByRole('switch', {name: '扇風機を集計に含める'});
        fireEvent.click(switches[0]);
        expect(screen.getByRole('heading', {name: '1.0A'})).toBeInTheDocument();
        expect(switches[1]).toHaveAttribute('aria-checked', 'false');
        fireEvent.click(switches[1]);
        expect(screen.getByRole('heading', {name: '2.0A'})).toBeInTheDocument();
    });

    it('explains that an inactive appliance is not counted when starting has no startup value', async () => {
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(catalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});
        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を起動中にする'}));

        const row = screen.getByRole('heading', {name: '冷蔵庫'}).closest('li');
        expect(row).not.toBeNull();
        expect(within(row as HTMLElement).getByText(/無効のため集計されません/)).toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '0.0A'})).toBeInTheDocument();
    });

    it('cancels the latest retry request when unmounted', async () => {
        let retrySignal: AbortSignal | null | undefined;
        const pendingRetry = new Promise<Response>(() => {
        });
        jest.spyOn(global, 'fetch')
            .mockRejectedValueOnce(new Error('network failure'))
            .mockImplementationOnce((_input, init) => {
                retrySignal = init?.signal;
                return pendingRetry;
            });
        const {unmount} = render(<Home/>, {reactStrictMode: false});

        const error = await screen.findByRole('alert');
        expect(error).toHaveTextContent('network failure');
        expect(error).toHaveTextContent('通信状況とCSVの形式・値を確認');
        fireEvent.click(screen.getByRole('button', {name: '再試行'}));
        expect(await screen.findByText('家電カタログを読み込み中...')).toBeInTheDocument();
        unmount();

        expect(retrySignal?.aborted).toBe(true);
    });

    it('preserves appliance state when editing and removes only the selected appliance', async () => {
        const editCatalog = `name,runningAmps,startupAmps,initiallyEnabled,note
冷蔵庫,2.5,4.0,false,目安
電子レンジ,15.0,,false,目安`;
        jest.spyOn(global, 'fetch').mockResolvedValue(createResponse(editCatalog));
        render(<Home/>, {reactStrictMode: false});
        await screen.findByRole('heading', {name: '登録家電一覧'});
        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を集計に含める'}));
        fireEvent.click(screen.getByRole('switch', {name: '冷蔵庫を起動中にする'}));
        fireEvent.click(screen.getByRole('button', {name: '冷蔵庫'}));
        expect(screen.getByRole('heading', {name: '編集'})).toBeInTheDocument();
        expect(screen.getByLabelText(/家電名/)).toHaveFocus();
        fireEvent.change(screen.getByLabelText(/家電名/), {target: {value: '冷蔵庫（編集）'}});
        fireEvent.change(screen.getByLabelText(/運転中アンペア数/), {target: {value: '3.0'}});
        fireEvent.click(screen.getByRole('button', {name: '変更を保存'}));

        expect(screen.getByRole('switch', {name: '冷蔵庫（編集）を集計に含める'})).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('switch', {name: '冷蔵庫（編集）を起動中にする'})).toHaveAttribute('aria-checked', 'true');
        expect(screen.getByRole('heading', {name: '4.0A'})).toBeInTheDocument();
        expect(screen.queryByRole('button', {name: '削除'})).not.toBeInTheDocument();

        const fridgeRow = screen.getByRole('heading', {name: '冷蔵庫（編集）'}).closest('li');
        expect(fridgeRow).not.toBeNull();
        expect(screen.queryByRole('button', {name: '編集'})).not.toBeInTheDocument();
        fireEvent.click(within(fridgeRow as HTMLElement).getByRole('button', {name: '冷蔵庫（編集）'}));
        expect(screen.getByRole('button', {name: '削除'})).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', {name: '削除'}));
        expect(screen.queryByRole('heading', {name: '冷蔵庫（編集）'})).not.toBeInTheDocument();
        expect(screen.getByRole('heading', {name: '電子レンジ'})).toBeInTheDocument();

        const microwaveRow = screen.getByRole('heading', {name: '電子レンジ'}).closest('li');
        expect(microwaveRow).not.toBeNull();
        fireEvent.click(within(microwaveRow as HTMLElement).getByRole('button', {name: '電子レンジ'}));
        fireEvent.click(screen.getByRole('button', {name: '削除'}));
        expect(screen.queryByRole('heading', {name: '電子レンジ'})).not.toBeInTheDocument();
        expect(screen.getByText(/下の「追加」フォーム/)).toBeInTheDocument();
    });
});
