
import LottieLint from './LottieLint';

function lottieLint(jsonData, language = 'zh') {
  const lottieLint = new LottieLint(jsonData, language);
  return lottieLint.getResult();
}

lottieLint.LottieLint = LottieLint;
export default lottieLint;
